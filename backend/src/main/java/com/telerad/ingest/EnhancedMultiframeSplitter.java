package com.telerad.ingest;

import org.dcm4che3.data.Attributes;
import org.dcm4che3.data.Tag;
import org.dcm4che3.data.UID;
import org.dcm4che3.emf.MultiframeExtractor;
import org.dcm4che3.io.DicomOutputStream;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * Enhanced MR / CT / PET (one file = the whole series, frames described by functional groups) → classic single-frame
 * MR / CT / PET images, as the viewer, thumbnails, slice counts and MPR expect.
 * <ul>
 *   <li>dcm4che's {@link MultiframeExtractor}: each frame's position, orientation, spacing, window and rescale come from
 *       the shared and per-frame functional groups.</li>
 *   <li>The Series Instance UID is kept (the series stays the same series); the new SOP Instance UIDs are derived from
 *       the original's (dcm4che's hash mapper), so the same file sent twice gives the same images and the existing
 *       duplicate check keeps working.</li>
 *   <li>Pixel data is copied unchanged: a compressed frame keeps its fragment (one fragment per frame), nothing is
 *       re-encoded.</li>
 * </ul>
 */
public final class EnhancedMultiframeSplitter {
    private EnhancedMultiframeSplitter() {}

    /** True for an Enhanced MR / CT / PET image the extractor can split. */
    public static boolean isEnhanced(Attributes dataset) {
        String cuid = dataset.getString(Tag.SOPClassUID);
        return cuid != null && MultiframeExtractor.isSupportedSOPClass(cuid);
    }

    /**
     * One DICOM file (file meta + dataset, same transfer syntax as the original) per frame, in frame order.
     *
     * @param dataset the whole Enhanced object, pixel data included
     * @param transferSyntaxUid the original's transfer syntax
     */
    public static List<byte[]> split(Attributes dataset, String transferSyntaxUid) throws IOException {
        int frames = dataset.getInt(Tag.NumberOfFrames, 1);
        MultiframeExtractor extractor = new MultiframeExtractor();
        extractor.setPreserveSeriesInstanceUID(true);
        String tsuid = transferSyntaxUid != null ? transferSyntaxUid : UID.ExplicitVRLittleEndian;
        List<byte[]> out = new ArrayList<>(frames);
        for (int frame = 0; frame < frames; frame++) {
            Attributes single = extractor.extract(dataset, frame);
            Attributes fmi = single.createFileMetaInformation(tsuid);
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (DicomOutputStream dos = new DicomOutputStream(bytes, UID.ExplicitVRLittleEndian)) {
                dos.writeDataset(fmi, single);
            }
            out.add(bytes.toByteArray());
        }
        return out;
    }
}
