package com.telerad.storage;

import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/admin/storage")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class StorageAdminController {
    private final GzipVariantService gzipVariantService;
    private final com.telerad.ingest.ImageTagBackfillService imageTagBackfillService;

    /** Create gzip copies for objects stored before they existed. Call repeatedly until remaining = 0. */
    @PostMapping("/gzip-backfill")
    public Map<String, Object> gzipBackfill(@RequestParam(defaultValue = "1000") int limit,
                                            @RequestParam(defaultValue = "4") int threads) throws InterruptedException {
        return gzipVariantService.backfill(Math.max(1, Math.min(limit, 5000)), threads);
    }

    /** Read the extra image / series tags for images stored before they were kept (also runs by itself). */
    @PostMapping("/image-tag-backfill")
    public Map<String, Object> imageTagBackfill(@RequestParam(defaultValue = "1000") int limit) {
        return imageTagBackfillService.backfill(Math.max(1, Math.min(limit, 5000)));
    }
}
