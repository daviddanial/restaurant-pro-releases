package com.telerad.ingest;

import com.telerad.study.Instance;
import com.telerad.study.Series;
import org.dcm4che3.data.Attributes;
import org.dcm4che3.data.Tag;

/**
 * The extra tags kept per image and series so the viewer has them before an image is loaded: placing measurement
 * copies on other slices (Frame of Reference, pixel spacing, slice thickness / location), ordering phases and time
 * points (acquisition / content / trigger time, temporal position, series time, contrast agent).
 */
public final class ImageTags {
    private ImageTags() {}

    /** Copy the tags from a DICOM header onto the image (and mark it as read). */
    public static void apply(Instance instance, Attributes attrs) {
        instance.setFrameOfReferenceUid(attrs.getString(Tag.FrameOfReferenceUID));
        instance.setPixelSpacing(doubles(attrs, Tag.PixelSpacing, 2));
        instance.setSliceThickness(number(attrs, Tag.SliceThickness));
        instance.setSliceLocation(number(attrs, Tag.SliceLocation));
        instance.setAcquisitionTime(time(attrs.getString(Tag.AcquisitionTime)));
        instance.setContentTime(time(attrs.getString(Tag.ContentTime)));
        instance.setTriggerTime(number(attrs, Tag.TriggerTime));
        int tp = attrs.getInt(Tag.TemporalPositionIdentifier, Integer.MIN_VALUE);
        instance.setTemporalPositionIdentifier(tp == Integer.MIN_VALUE ? null : tp);
        instance.setTagsChecked(true);
    }

    /** Copy the series tags (kept when an image of the series does not have them). */
    public static void apply(Series series, Attributes attrs) {
        String t = time(attrs.getString(Tag.SeriesTime));
        if (t != null) series.setSeriesTime(t);
        String agent = attrs.getString(Tag.ContrastBolusAgent);
        if (agent != null && !agent.isBlank()) series.setContrastBolusAgent(agent.length() > 255 ? agent.substring(0, 255) : agent.trim());
    }

    static Double number(Attributes attrs, int tag) {
        if (!attrs.containsValue(tag)) return null;
        double v = attrs.getDouble(tag, Double.NaN);
        return Double.isFinite(v) ? v : null;
    }

    static String doubles(Attributes attrs, int tag, int count) {
        double[] v = attrs.getDoubles(tag);
        if (v == null || v.length < count) return null;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < count; i++) {
            if (!Double.isFinite(v[i])) return null;
            if (i > 0) sb.append(',');
            sb.append(v[i]);
        }
        return sb.toString();
    }

    /** DICOM TM as in the file, trimmed to the column size. */
    static String time(String tm) {
        if (tm == null || tm.isBlank()) return null;
        String t = tm.trim();
        return t.length() > 16 ? t.substring(0, 16) : t;
    }
}
