-- Card "Backend: measurement groups, batch save/delete, extra DICOM tags".

-- Measurements copied together (RadiAnt "Duplicate in all images of the series") share a group id. The viewer
-- already keeps it inside the measurement JSON (metadata.groupId); it becomes a column so a group can be found and
-- deleted in one statement. Existing rows: taken from the JSON.
ALTER TABLE study_measurements ADD COLUMN group_id VARCHAR(64);
UPDATE study_measurements
   SET group_id = substring(data_json from '"groupId"\s*:\s*"([A-Za-z0-9-]{1,64})"')
 WHERE data_json LIKE '%"groupId"%';
CREATE INDEX idx_study_measurements_group ON study_measurements (study_id, group_id);
CREATE INDEX idx_study_measurements_series ON study_measurements (study_id, series_instance_uid);

-- Tags the viewer needs before an image is loaded (placing copies on other slices, ordering phases, sync).
ALTER TABLE instances ADD COLUMN frame_of_reference_uid VARCHAR(128);
ALTER TABLE instances ADD COLUMN pixel_spacing VARCHAR(64);
ALTER TABLE instances ADD COLUMN slice_thickness DOUBLE PRECISION;
ALTER TABLE instances ADD COLUMN slice_location DOUBLE PRECISION;
ALTER TABLE instances ADD COLUMN acquisition_time VARCHAR(16);
ALTER TABLE instances ADD COLUMN content_time VARCHAR(16);
ALTER TABLE instances ADD COLUMN trigger_time DOUBLE PRECISION;
ALTER TABLE instances ADD COLUMN temporal_position_identifier INTEGER;
-- False until these tags were read (at ingest, or by the background backfill for older images).
ALTER TABLE instances ADD COLUMN tags_checked BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX idx_instances_tags_unchecked ON instances (tags_checked) WHERE tags_checked = FALSE;

ALTER TABLE series ADD COLUMN series_time VARCHAR(16);
ALTER TABLE series ADD COLUMN contrast_bolus_agent VARCHAR(255);
