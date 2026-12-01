package com.telerad.preset;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface WindowPresetRepository extends JpaRepository<WindowPreset, UUID> {
    List<WindowPreset> findByScopeAndUserIdOrderBySortOrderAsc(WindowPreset.Scope scope, UUID userId);
    List<WindowPreset> findByScopeAndTenantIdOrderBySortOrderAsc(WindowPreset.Scope scope, UUID tenantId);

    @Modifying
    @Query("delete from WindowPreset p where p.scope = :scope and p.userId = :userId")
    int deleteUserPresets(@Param("scope") WindowPreset.Scope scope, @Param("userId") UUID userId);

    @Modifying
    @Query("delete from WindowPreset p where p.scope = :scope and p.tenantId = :tenantId")
    int deleteHospitalPresets(@Param("scope") WindowPreset.Scope scope, @Param("tenantId") UUID tenantId);
}
