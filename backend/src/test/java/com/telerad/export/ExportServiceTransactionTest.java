package com.telerad.export;

import com.telerad.share.SharePrincipal;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * start / startForShare register an after-commit hook to run the export worker. Without a transaction that
 * call throws "Transaction synchronization is not active" and every DICOM export returns HTTP 500 (Bug 02:
 * a helper method had been inserted between @Transactional and start()).
 */
class ExportServiceTransactionTest {

    @Test
    void startRunsInATransaction() throws Exception {
        Method m = ExportService.class.getMethod("start", UUID.class, ExportService.StartRequest.class);
        assertThat(m.getAnnotation(Transactional.class)).isNotNull();
    }

    @Test
    void startForShareRunsInATransaction() throws Exception {
        Method m = ExportService.class.getMethod("startForShare", UUID.class, ExportService.StartRequest.class,
                SharePrincipal.class);
        assertThat(m.getAnnotation(Transactional.class)).isNotNull();
    }
}
