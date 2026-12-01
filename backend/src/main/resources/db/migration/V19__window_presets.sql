-- Card 5.5: window (W/L) presets kept on the server.
--   USER     — a user's own presets; they follow the user to any computer.
--   HOSPITAL — a hospital's presets, edited by a Telerad admin, shown on that hospital's studies.
-- On the same number key: the user's own preset, then the hospital's, then RadiAnt's built-in.
CREATE TABLE wl_presets (
    id              UUID PRIMARY KEY,
    scope           VARCHAR(16) NOT NULL CHECK (scope IN ('USER', 'HOSPITAL')),
    user_id         UUID REFERENCES users(id) ON DELETE CASCADE,
    tenant_id       UUID REFERENCES tenants(id) ON DELETE CASCADE,
    modality        VARCHAR(16) NOT NULL,
    name            VARCHAR(64) NOT NULL,
    window_center   DOUBLE PRECISION NOT NULL,
    window_width    DOUBLE PRECISION NOT NULL CHECK (window_width > 0),
    shortcut_key    SMALLINT CHECK (shortcut_key BETWEEN 2 AND 9),
    sort_order      INT NOT NULL DEFAULT 0,
    updated_by      UUID,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((scope = 'USER' AND user_id IS NOT NULL AND tenant_id IS NULL)
        OR (scope = 'HOSPITAL' AND tenant_id IS NOT NULL AND user_id IS NULL))
);
CREATE INDEX idx_wl_presets_user ON wl_presets (user_id) WHERE scope = 'USER';
CREATE INDEX idx_wl_presets_tenant ON wl_presets (tenant_id) WHERE scope = 'HOSPITAL';
-- One preset per number key and modality, per owner.
CREATE UNIQUE INDEX ux_wl_presets_user_key ON wl_presets (user_id, modality, shortcut_key) WHERE scope = 'USER' AND shortcut_key IS NOT NULL;
CREATE UNIQUE INDEX ux_wl_presets_tenant_key ON wl_presets (tenant_id, modality, shortcut_key) WHERE scope = 'HOSPITAL' AND shortcut_key IS NOT NULL;

-- Users who saved their presets on the server at least once (until then the viewer imports this browser's ones).
CREATE TABLE wl_presets_saved (
    user_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    saved_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
