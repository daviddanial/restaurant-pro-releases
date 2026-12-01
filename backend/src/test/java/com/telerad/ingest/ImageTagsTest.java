package com.telerad.ingest;

import com.telerad.study.Instance;
import com.telerad.study.Series;
import org.dcm4che3.data.Attributes;
import org.dcm4che3.data.Tag;
import org.dcm4che3.data.VR;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ImageTagsTest {
    @Test
    void theExtraTagsAreKeptForTheViewer() {
        Attributes a = new Attributes();
        a.setString(Tag.FrameOfReferenceUID, VR.UI, "1.2.840.99");
        a.setDouble(Tag.PixelSpacing, VR.DS, 0.703, 0.703);
        a.setDouble(Tag.SliceThickness, VR.DS, 2.0);
        a.setDouble(Tag.SliceLocation, VR.DS, -134.5);
        a.setString(Tag.AcquisitionTime, VR.TM, "111846.123456");
        a.setString(Tag.ContentTime, VR.TM, "111900");
        a.setDouble(Tag.TriggerTime, VR.DS, 412.5);
        a.setInt(Tag.TemporalPositionIdentifier, VR.IS, 3);
        a.setString(Tag.SeriesTime, VR.TM, "111830");
        a.setString(Tag.ContrastBolusAgent, VR.LO, "Iomeprol 400");

        Instance i = new Instance();
        Series s = new Series();
        ImageTags.apply(i, a);
        ImageTags.apply(s, a);

        assertThat(i.getFrameOfReferenceUid()).isEqualTo("1.2.840.99");
        assertThat(i.getPixelSpacing()).isEqualTo("0.703,0.703");
        assertThat(i.getSliceThickness()).isEqualTo(2.0);
        assertThat(i.getSliceLocation()).isEqualTo(-134.5);
        assertThat(i.getAcquisitionTime()).isEqualTo("111846.123456");
        assertThat(i.getContentTime()).isEqualTo("111900");
        assertThat(i.getTriggerTime()).isEqualTo(412.5);
        assertThat(i.getTemporalPositionIdentifier()).isEqualTo(3);
        assertThat(i.isTagsChecked()).isTrue();
        assertThat(s.getSeriesTime()).isEqualTo("111830");
        assertThat(s.getContrastBolusAgent()).isEqualTo("Iomeprol 400");
    }

    @Test
    void missingTagsStayEmptyAndASeriesKeepsWhatItHad() {
        Instance i = new Instance();
        ImageTags.apply(i, new Attributes());
        assertThat(i.getPixelSpacing()).isNull();
        assertThat(i.getTriggerTime()).isNull();
        assertThat(i.getTemporalPositionIdentifier()).isNull();
        assertThat(i.isTagsChecked()).isTrue();
        Series s = new Series();
        s.setSeriesTime("111830");
        ImageTags.apply(s, new Attributes());
        assertThat(s.getSeriesTime()).isEqualTo("111830");
    }
}
