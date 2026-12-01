package com.telerad.preset;

import com.telerad.audit.AuditService;
import com.telerad.auth.UserPrincipal;
import com.telerad.common.Role;
import com.telerad.study.Study;
import com.telerad.study.StudyRepository;
import com.telerad.tenant.TenantRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Window (W/L) presets on the server (card 5.5).
 * <ul>
 *   <li>A user's own presets follow the user to any computer; only the user changes them.</li>
 *   <li>A hospital's presets are edited by a Telerad admin and shown, read-only, on that hospital's studies — for a
 *       radiologist (who belongs to no hospital) that is the hospital of the study that is open.</li>
 *   <li>The viewer puts them together: on the same number key the user's own wins, then the hospital's, then
 *       RadiAnt's built-in.</li>
 * </ul>
 * Every save is written to the audit log.
 */
@Service
@RequiredArgsConstructor
public class WindowPresetService {
    static final int MAX_PRESETS = 200;
    private static final Pattern MODALITY = Pattern.compile("[A-Z0-9]{1,16}");

    private final WindowPresetRepository repository;
    private final StudyRepository studyRepository;
    private final TenantRepository tenantRepository;
    private final AuditService auditService;
    private final JdbcTemplate jdbc;

    public record PresetInput(String modality, String name, Double center, Double width, Integer key) {}

    public record PresetDto(UUID id, String modality, String name, double center, double width, Integer key) {}

    /** The user's own presets; {@code saved} is false until the user saved them here once (the viewer then imports its browser copy). */
    public record MinePresets(List<PresetDto> presets, boolean saved) {}

    public record HospitalPresets(UUID tenantId, String hospitalName, List<PresetDto> presets) {}

    // ---------------------------------------------------------------- the user's own

    @Transactional(readOnly = true)
    public MinePresets mine() {
        UserPrincipal user = UserPrincipal.current();
        List<PresetDto> list = repository.findByScopeAndUserIdOrderBySortOrderAsc(WindowPreset.Scope.USER, user.getId())
                .stream().map(WindowPresetService::toDto).toList();
        return new MinePresets(list, saved(user.getId()));
    }

    /** Replace the user's own presets with this list (the viewer always sends the whole list). */
    @Transactional
    public MinePresets replaceMine(List<PresetInput> input) {
        UserPrincipal user = UserPrincipal.current();
        List<PresetInput> list = validate(input);
        repository.deleteUserPresets(WindowPreset.Scope.USER, user.getId());
        List<WindowPreset> rows = build(list, user.getId(), WindowPreset.Scope.USER, user.getId(), null);
        repository.saveAll(rows);
        jdbc.update("INSERT INTO wl_presets_saved (user_id) VALUES (?) ON CONFLICT (user_id) DO UPDATE SET saved_at = NOW()", user.getId());
        auditService.record(user.getTenantId(), user.getId(), "WL_PRESETS_SAVE", "WindowPreset", user.getId().toString(),
                "own presets=" + rows.size(), null);
        return new MinePresets(rows.stream().map(WindowPresetService::toDto).toList(), true);
    }

    // ---------------------------------------------------------------- a hospital's

    /** The presets of the study's hospital — for anyone who may view the study. */
    @Transactional(readOnly = true)
    public HospitalPresets forStudy(UUID studyId) {
        UserPrincipal user = UserPrincipal.current();
        Study study = studyRepository.findById(studyId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Study not found"));
        boolean allowed = user.getRole() == Role.ADMIN || user.getRole() == Role.RADIOLOGIST
                || (user.getRole() == Role.HOSPITAL_USER && study.getTenantId().equals(user.getTenantId()));
        if (!allowed) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return hospital(study.getTenantId());
    }

    /** Admin: a hospital's presets. */
    @Transactional(readOnly = true)
    public HospitalPresets hospital(UUID tenantId) {
        String name = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Hospital not found")).getName();
        List<PresetDto> list = repository.findByScopeAndTenantIdOrderBySortOrderAsc(WindowPreset.Scope.HOSPITAL, tenantId)
                .stream().map(WindowPresetService::toDto).toList();
        return new HospitalPresets(tenantId, name, list);
    }

    /** Admin: replace a hospital's presets (after its radiologists agreed on the values). */
    @Transactional
    public HospitalPresets replaceHospital(UUID tenantId, List<PresetInput> input) {
        UserPrincipal user = UserPrincipal.current();
        if (user.getRole() != Role.ADMIN) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        String name = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Hospital not found")).getName();
        List<PresetInput> list = validate(input);
        repository.deleteHospitalPresets(WindowPreset.Scope.HOSPITAL, tenantId);
        List<WindowPreset> rows = build(list, user.getId(), WindowPreset.Scope.HOSPITAL, null, tenantId);
        repository.saveAll(rows);
        auditService.record(tenantId, user.getId(), "WL_PRESETS_HOSPITAL_SAVE", "WindowPreset", tenantId.toString(),
                "hospital presets=" + rows.size(), null);
        return new HospitalPresets(tenantId, name, rows.stream().map(WindowPresetService::toDto).toList());
    }

    // ---------------------------------------------------------------- helpers

    private boolean saved(UUID userId) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM wl_presets_saved WHERE user_id = ?", Integer.class, userId);
        return n != null && n > 0;
    }

    private static List<WindowPreset> build(List<PresetInput> list, UUID by, WindowPreset.Scope scope, UUID userId, UUID tenantId) {
        Instant now = Instant.now();
        List<WindowPreset> rows = new ArrayList<>(list.size());
        int order = 0;
        for (PresetInput p : list) {
            rows.add(WindowPreset.builder()
                    .id(UUID.randomUUID()).scope(scope).userId(userId).tenantId(tenantId)
                    .modality(p.modality().trim().toUpperCase(Locale.ROOT)).name(p.name().trim())
                    .windowCenter(p.center()).windowWidth(p.width()).shortcutKey(p.key())
                    .sortOrder(order++).updatedBy(by).updatedAt(now)
                    .build());
        }
        return rows;
    }

    /** Same rules as the viewer's Custom window → Presets: a name, a window, key 2–9 at most once and a name once per modality. */
    static List<PresetInput> validate(List<PresetInput> input) {
        List<PresetInput> list = input == null ? List.of() : input;
        if (list.size() > MAX_PRESETS) throw bad("At most " + MAX_PRESETS + " presets");
        Set<String> keys = new HashSet<>();
        Set<String> names = new HashSet<>();
        for (PresetInput p : list) {
            if (p == null) throw bad("Missing preset");
            String modality = p.modality() == null ? "" : p.modality().trim().toUpperCase(Locale.ROOT);
            if (!MODALITY.matcher(modality).matches()) throw bad("Invalid modality");
            String name = p.name() == null ? "" : p.name().trim();
            if (name.isEmpty() || name.length() > 64) throw bad("A preset needs a name (at most 64 characters)");
            if (p.center() == null || !Double.isFinite(p.center()) || Math.abs(p.center()) > 1_000_000) throw bad("Invalid window level");
            if (p.width() == null || !Double.isFinite(p.width()) || p.width() <= 0 || p.width() > 2_000_000) throw bad("Invalid window width");
            if (p.key() != null && (p.key() < 2 || p.key() > 9)) throw bad("Shortcut key must be 2–9");
            if (p.key() != null && !keys.add(modality + "#" + p.key())) throw bad("Key " + p.key() + " is used twice for " + modality);
            if (!names.add(modality + "#" + name.toLowerCase(Locale.ROOT))) throw bad("\"" + name + "\" is there twice for " + modality);
        }
        return list;
    }

    private static PresetDto toDto(WindowPreset p) {
        return new PresetDto(p.getId(), p.getModality(), p.getName(), p.getWindowCenter(), p.getWindowWidth(), p.getShortcutKey());
    }

    private static ResponseStatusException bad(String msg) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, msg);
    }
}
