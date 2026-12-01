package com.telerad.ingest;

import com.telerad.storage.ObjectStorageService;
import com.telerad.study.Instance;
import com.telerad.study.InstanceRepository;
import com.telerad.study.SeriesRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.dcm4che3.data.Attributes;
import org.dcm4che3.data.Tag;
import org.dcm4che3.io.DicomInputStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Fills in the extra image / series tags ({@link ImageTags}) for images stored before they were kept. Only the header
 * of each file is read (it stops before the pixel data). Images kept only on a hospital server (local-first, no cloud
 * copy) cannot be read here; they are counted in the log and get their tags when their file arrives.
 * Runs by itself in small batches ({@code telerad.backfill.image-tags.*}) and can be started by an admin.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ImageTagBackfillService {
    private final InstanceRepository instanceRepository;
    private final SeriesRepository seriesRepository;
    private final ObjectStorageService storage;
    private final TransactionTemplate transactions;

    @Value("${telerad.backfill.image-tags.enabled:true}")
    private boolean enabled;

    @Value("${telerad.backfill.image-tags.batch:500}")
    private int batch;

    private volatile boolean edgeOnlyLogged = false;

    /** One small batch now and then, until every image with a cloud copy has its tags. */
    @Scheduled(initialDelayString = "${telerad.backfill.image-tags.initial-delay-ms:60000}",
            fixedDelayString = "${telerad.backfill.image-tags.delay-ms:20000}")
    public void scheduled() {
        if (!enabled) return;
        try {
            Map<String, Object> r = backfill(batch);
            if (((Number) r.get("processed")).intValue() > 0) log.info("Image tag backfill: {}", r);
        } catch (Exception e) {
            log.warn("Image tag backfill failed: {}", e.getMessage());
        }
    }

    /** Read the tags of up to {@code limit} images; returns counts and what is left. */
    public Map<String, Object> backfill(int limit) {
        long started = System.currentTimeMillis();
        List<UUID> ids = instanceRepository.findIdsWithUncheckedTags(PageRequest.of(0, Math.max(1, limit)));
        int done = 0;
        int failed = 0;
        for (UUID id : ids) {
            try {
                Boolean ok = transactions.execute(tx -> {
                    try {
                        return readOne(id);
                    } catch (Exception e) {
                        throw new IllegalStateException(e.getMessage(), e);
                    }
                });
                if (Boolean.TRUE.equals(ok)) done++;
            } catch (Exception e) {
                failed++;
                log.warn("Image tag backfill failed for instance {}: {}", id, e.getMessage());
                // Do not try the same broken file again and again.
                transactions.executeWithoutResult(tx -> instanceRepository.findById(id).ifPresent(i -> {
                    i.setTagsChecked(true);
                    instanceRepository.save(i);
                }));
            }
        }
        long edgeOnly = instanceRepository.countEdgeOnlyWithUncheckedTags();
        if (edgeOnly > 0 && !edgeOnlyLogged) {
            log.info("Image tag backfill: {} images are only on a hospital server; they get their tags when their file arrives", edgeOnly);
            edgeOnlyLogged = true;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("processed", ids.size());
        out.put("updated", done);
        out.put("failed", failed);
        out.put("remaining", instanceRepository.countWithUncheckedTags());
        out.put("edgeOnlySkipped", edgeOnly);
        out.put("ms", System.currentTimeMillis() - started);
        return out;
    }

    private boolean readOne(UUID id) throws Exception {
        Instance inst = instanceRepository.findById(id).orElse(null);
        if (inst == null || inst.isTagsChecked() || inst.getStorageKey() == null) return false;
        Attributes header;
        try (InputStream in = storage.getStream(inst.getStorageKey()); DicomInputStream dis = new DicomInputStream(in)) {
            header = dis.readDataset(-1, Tag.PixelData);
        }
        ImageTags.apply(inst, header);
        ImageTags.apply(inst.getSeries(), header);
        seriesRepository.save(inst.getSeries());
        instanceRepository.save(inst);
        return true;
    }
}
