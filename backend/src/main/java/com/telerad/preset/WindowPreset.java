package com.telerad.preset;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/** A window (W/L) preset: a user's own, or a hospital's (card 5.5). */
@Entity
@Table(name = "wl_presets")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WindowPreset {
    public enum Scope { USER, HOSPITAL }

    @Id
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Scope scope;

    @Column(name = "user_id")
    private UUID userId;

    @Column(name = "tenant_id")
    private UUID tenantId;

    @Column(nullable = false, length = 16)
    private String modality;

    @Column(nullable = false, length = 64)
    private String name;

    @Column(name = "window_center", nullable = false)
    private double windowCenter;

    @Column(name = "window_width", nullable = false)
    private double windowWidth;

    /** Number key 2–9, or null (menu only). */
    @Column(name = "shortcut_key")
    @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.SMALLINT)
    private Integer shortcutKey;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "updated_by")
    private UUID updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
