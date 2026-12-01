package com.telerad.ingest;

import org.dcm4che3.data.Attributes;
import org.dcm4che3.data.Sequence;
import org.dcm4che3.data.Tag;
import org.dcm4che3.data.UID;
import org.dcm4che3.data.VR;
import org.dcm4che3.io.DicomInputStream;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class EnhancedMultiframeSplitterTest {

    /** A small Enhanced MR: 3 frames of 2 × 2 pixels, positions 0 / 5 / 10 mm, spacing 0.8 mm, window 300 / 600. */
    static Attributes enhancedMr() {
        Attributes a = new Attributes();
        a.setString(Tag.SOPClassUID, VR.UI, UID.EnhancedMRImageStorage);
        a.setString(Tag.SOPInstanceUID, VR.UI, "1.2.3.4.100");
        a.setString(Tag.StudyInstanceUID, VR.UI, "1.2.3.4.1");
        a.setString(Tag.SeriesInstanceUID, VR.UI, "1.2.3.4.2");
        a.setString(Tag.Modality, VR.CS, "MR");
        a.setString(Tag.ImageType, VR.CS, "ORIGINAL", "PRIMARY", "M", "NONE");
        a.setString(Tag.ContentDate, VR.DA, "20260101");
        a.setString(Tag.ContentTime, VR.TM, "120000");
        a.setInt(Tag.InstanceNumber, VR.IS, 1);
        a.setInt(Tag.NumberOfFrames, VR.IS, 3);
        a.setInt(Tag.Rows, VR.US, 2);
        a.setInt(Tag.Columns, VR.US, 2);
        a.setInt(Tag.SamplesPerPixel, VR.US, 1);
        a.setString(Tag.PhotometricInterpretation, VR.CS, "MONOCHROME2");
        a.setInt(Tag.BitsAllocated, VR.US, 16);
        a.setInt(Tag.BitsStored, VR.US, 12);
        a.setInt(Tag.HighBit, VR.US, 11);
        a.setInt(Tag.PixelRepresentation, VR.US, 0);

        Sequence shared = a.newSequence(Tag.SharedFunctionalGroupsSequence, 1);
        Attributes s = new Attributes();
        Attributes measures = new Attributes();
        measures.setDouble(Tag.PixelSpacing, VR.DS, 0.8, 0.8);
        measures.setDouble(Tag.SliceThickness, VR.DS, 5.0);
        s.newSequence(Tag.PixelMeasuresSequence, 1).add(measures);
        Attributes orient = new Attributes();
        orient.setDouble(Tag.ImageOrientationPatient, VR.DS, 1, 0, 0, 0, 1, 0);
        s.newSequence(Tag.PlaneOrientationSequence, 1).add(orient);
        Attributes voi = new Attributes();
        voi.setDouble(Tag.WindowCenter, VR.DS, 300);
        voi.setDouble(Tag.WindowWidth, VR.DS, 600);
        s.newSequence(Tag.FrameVOILUTSequence, 1).add(voi);
        Attributes frameType = new Attributes();
        frameType.setString(Tag.FrameType, VR.CS, "ORIGINAL", "PRIMARY", "M", "NONE");
        s.newSequence(Tag.MRImageFrameTypeSequence, 1).add(frameType);
        shared.add(s);

        Sequence perFrame = a.newSequence(Tag.PerFrameFunctionalGroupsSequence, 3);
        for (int f = 0; f < 3; f++) {
            Attributes item = new Attributes();
            Attributes pos = new Attributes();
            pos.setDouble(Tag.ImagePositionPatient, VR.DS, -10, -10, 5.0 * f);
            item.newSequence(Tag.PlanePositionSequence, 1).add(pos);
            Attributes content = new Attributes();
            content.setInt(Tag.InStackPositionNumber, VR.UL, f + 1);
            item.newSequence(Tag.FrameContentSequence, 1).add(content);
            perFrame.add(item);
        }
        byte[] pixels = new byte[3 * 2 * 2 * 2];
        for (int i = 0; i < pixels.length; i++) pixels[i] = (byte) i;
        a.setBytes(Tag.PixelData, VR.OW, pixels);
        return a;
    }

    private static Attributes read(byte[] file) throws Exception {
        try (DicomInputStream dis = new DicomInputStream(new ByteArrayInputStream(file))) {
            return dis.readDataset(-1, -1);
        }
    }

    @Test
    void enhancedMrIsRecognised() {
        assertThat(EnhancedMultiframeSplitter.isEnhanced(enhancedMr())).isTrue();
        Attributes classic = new Attributes();
        classic.setString(Tag.SOPClassUID, VR.UI, UID.MRImageStorage);
        assertThat(EnhancedMultiframeSplitter.isEnhanced(classic)).isFalse();
    }

    @Test
    void splitsIntoClassicImagesOfTheSameSeriesWithPerFramePositions() throws Exception {
        List<byte[]> files = EnhancedMultiframeSplitter.split(enhancedMr(), UID.ExplicitVRLittleEndian);
        assertThat(files).hasSize(3);
        List<String> sops = new ArrayList<>();
        for (int f = 0; f < 3; f++) {
            Attributes img = read(files.get(f));
            assertThat(img.getString(Tag.SOPClassUID)).isEqualTo(UID.MRImageStorage);
            assertThat(img.getString(Tag.SeriesInstanceUID)).isEqualTo("1.2.3.4.2");
            assertThat(img.getString(Tag.StudyInstanceUID)).isEqualTo("1.2.3.4.1");
            assertThat(img.getDoubles(Tag.ImagePositionPatient)).containsExactly(-10, -10, 5.0 * f);
            assertThat(img.getDoubles(Tag.ImageOrientationPatient)).containsExactly(1, 0, 0, 0, 1, 0);
            assertThat(img.getDoubles(Tag.PixelSpacing)).containsExactly(0.8, 0.8);
            assertThat(img.getDouble(Tag.WindowCenter, 0)).isEqualTo(300);
            assertThat(img.getInt(Tag.NumberOfFrames, 1)).isEqualTo(1);
            // Pixels of this frame, unchanged.
            byte[] expected = Arrays.copyOfRange(enhancedMr().getBytes(Tag.PixelData), f * 8, f * 8 + 8);
            assertThat(img.getBytes(Tag.PixelData)).isEqualTo(expected);
            sops.add(img.getString(Tag.SOPInstanceUID));
        }
        assertThat(sops).doesNotHaveDuplicates().doesNotContain("1.2.3.4.100");
    }

    @Test
    void theSameFileGivesTheSameImages() throws Exception {
        List<byte[]> a = EnhancedMultiframeSplitter.split(enhancedMr(), UID.ExplicitVRLittleEndian);
        List<byte[]> b = EnhancedMultiframeSplitter.split(enhancedMr(), UID.ExplicitVRLittleEndian);
        for (int i = 0; i < a.size(); i++) {
            assertThat(read(a.get(i)).getString(Tag.SOPInstanceUID)).isEqualTo(read(b.get(i)).getString(Tag.SOPInstanceUID));
        }
    }
}
