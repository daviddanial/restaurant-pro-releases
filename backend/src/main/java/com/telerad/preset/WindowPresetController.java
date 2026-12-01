package com.telerad.preset;

import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class WindowPresetController {
    private final WindowPresetService service;

    /** The caller's own window presets. */
    @GetMapping("/api/wl-presets/mine")
    @PreAuthorize("hasAnyRole('ADMIN','RADIOLOGIST','HOSPITAL_USER')")
    public WindowPresetService.MinePresets mine() {
        return service.mine();
    }

    @PutMapping("/api/wl-presets/mine")
    @PreAuthorize("hasAnyRole('ADMIN','RADIOLOGIST','HOSPITAL_USER')")
    public WindowPresetService.MinePresets saveMine(@RequestBody List<WindowPresetService.PresetInput> presets) {
        return service.replaceMine(presets);
    }

    /** The presets of the study's hospital (read-only for everyone but an admin). */
    @GetMapping("/api/studies/{studyId}/wl-presets")
    @PreAuthorize("hasAnyRole('ADMIN','RADIOLOGIST','HOSPITAL_USER')")
    public WindowPresetService.HospitalPresets forStudy(@PathVariable UUID studyId) {
        return service.forStudy(studyId);
    }

    @GetMapping("/api/admin/hospitals/{tenantId}/wl-presets")
    @PreAuthorize("hasRole('ADMIN')")
    public WindowPresetService.HospitalPresets hospital(@PathVariable UUID tenantId) {
        return service.hospital(tenantId);
    }

    @PutMapping("/api/admin/hospitals/{tenantId}/wl-presets")
    @PreAuthorize("hasRole('ADMIN')")
    public WindowPresetService.HospitalPresets saveHospital(@PathVariable UUID tenantId,
                                                            @RequestBody List<WindowPresetService.PresetInput> presets) {
        return service.replaceHospital(tenantId, presets);
    }
}
