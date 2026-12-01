package com.telerad.ingest;

import com.telerad.common.StudySource;
import com.telerad.storage.ObjectStorageService;
import com.telerad.study.Instance;
import com.telerad.study.InstanceRepository;
import com.telerad.study.Study;
import com.telerad.study.StudyRepository;
import org.dcm4che3.data.Attributes;
import org.dcm4che3.data.UID;
import org.dcm4che3.io.DicomOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.ByteArrayOutputStream;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DicomObjectIngestServiceEnhancedTest {
    @Mock ObjectStorageService storage;
    @Mock IngestPublisher publisher;
    @Mock StudyRepository studyRepository;
    @Mock InstanceRepository instanceRepository;
    @Mock IngestWorker ingestWorker;
    @InjectMocks DicomObjectIngestService service;

    private static byte[] file(Attributes ds) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (DicomOutputStream dos = new DicomOutputStream(out, UID.ExplicitVRLittleEndian)) {
            dos.writeDataset(ds.createFileMetaInformation(UID.ExplicitVRLittleEndian), ds);
        }
        return out.toByteArray();
    }

    @Test
    void enhancedFileStoresTheOriginalAndOneImagePerFrameOfTheSameSeries() throws Exception {
        UUID tenant = UUID.randomUUID();
        when(instanceRepository.findBySopInstanceUid(anyString())).thenReturn(Optional.empty());
        when(ingestWorker.upsertFromDataset(eq(tenant), anyString(), any(Attributes.class), anyString(), eq(StudySource.UPLOAD))).thenReturn(new Study());

        var r = service.ingestBytes(tenant, file(EnhancedMultiframeSplitterTest.enhancedMr()), StudySource.UPLOAD, null, "UPLOAD");

        assertThat(r.imagesStored()).isEqualTo(3);
        assertThat(r.stored()).isTrue();
        ArgumentCaptor<String> keys = ArgumentCaptor.forClass(String.class);
        verify(storage, times(4)).put(keys.capture(), any(byte[].class), eq("application/dicom"));
        List<String> stored = keys.getAllValues();
        String series = tenant + "/1.2.3.4.1/1.2.3.4.2/";
        assertThat(stored).contains(series + "enhanced/1.2.3.4.100.dcm");
        assertThat(stored).filteredOn(k -> !k.contains("/enhanced/")).hasSize(3).allMatch(k -> k.startsWith(series));
        // The images are indexed (not the Enhanced object itself) and queued for the worker.
        verify(ingestWorker, times(3)).upsertFromDataset(eq(tenant), anyString(), any(Attributes.class), anyString(), eq(StudySource.UPLOAD));
        verify(publisher, times(3)).publish(eq(tenant), anyString(), eq("1.2.3.4.1"), eq("UPLOAD"), eq(null));
    }

    @Test
    void theSameEnhancedFileAgainStoresNothingNew() throws Exception {
        UUID tenant = UUID.randomUUID();
        Set<String> known = new HashSet<>();
        when(instanceRepository.findBySopInstanceUid(anyString())).thenAnswer(inv -> {
            String sop = inv.getArgument(0);
            if (!known.contains(sop)) return Optional.empty();
            Instance i = new Instance();
            i.setStorageKey("k");
            return Optional.of(i);
        });
        when(ingestWorker.upsertFromDataset(eq(tenant), anyString(), any(Attributes.class), anyString(), any())).thenAnswer(inv -> {
            known.add(((Attributes) inv.getArgument(2)).getString(org.dcm4che3.data.Tag.SOPInstanceUID));
            return new Study();
        });
        byte[] data = file(EnhancedMultiframeSplitterTest.enhancedMr());
        assertThat(service.ingestBytes(tenant, data, StudySource.UPLOAD, null, "UPLOAD").imagesStored()).isEqualTo(3);
        when(storage.exists(anyString())).thenReturn(true);
        var again = service.ingestBytes(tenant, data, StudySource.UPLOAD, null, "UPLOAD");
        assertThat(again.imagesStored()).isZero();
        assertThat(again.duplicate()).isTrue();
    }
}
