-- =====================================================================
-- 03_activity_retention.sql   (Oracle 11g)
-- Deletes AUDIT_LOGS rows older than 90 days, once a week.
--
-- AUDIT_LOGS, IDX_AUDIT_LOGS_CREATEDAT, LOG_ACTIVITY and
-- GET_RECENT_ACTIVITIES already exist and are not changed here.
-- =====================================================================


-- ---------------------------------------------------------------------
-- STEP 1: run as SYSTEM (or another DBA user)
-- ---------------------------------------------------------------------
GRANT CREATE JOB TO spos;


-- ---------------------------------------------------------------------
-- STEP 2: run as SPOS. Read-only preview: rows the first run will delete
-- ---------------------------------------------------------------------
SELECT COUNT(*) AS total_rows,
       COUNT(CASE WHEN createdat < SYSDATE - 90 THEN 1 END) AS rows_to_delete
  FROM audit_logs;


-- ---------------------------------------------------------------------
-- STEP 3: run as SPOS. Purge procedure
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE purge_audit_logs
AS
BEGIN
  DELETE FROM audit_logs WHERE createdat < SYSDATE - 90;
  COMMIT;
END;
/


-- ---------------------------------------------------------------------
-- STEP 4: run as SPOS. Weekly job: Sunday 03:00, database server time
-- ---------------------------------------------------------------------
BEGIN
  DBMS_SCHEDULER.CREATE_JOB(
    job_name        => 'JOB_PURGE_AUDIT_LOGS',
    job_type        => 'STORED_PROCEDURE',
    job_action      => 'PURGE_AUDIT_LOGS',
    start_date      => SYSTIMESTAMP,
    repeat_interval => 'FREQ=WEEKLY;BYDAY=SUN;BYHOUR=3;BYMINUTE=0;BYSECOND=0',
    enabled         => TRUE,
    comments        => 'Deletes AUDIT_LOGS rows older than 90 days'
  );
END;
/


-- ---------------------------------------------------------------------
-- CHECK: run as SPOS (read-only)
-- ---------------------------------------------------------------------
-- Expect STATUS = VALID
SELECT object_name, status
  FROM user_objects
 WHERE object_name = 'PURGE_AUDIT_LOGS';

-- Expect ENABLED = TRUE and NEXT_RUN_DATE on the coming Sunday at 03:00
SELECT job_name, enabled, state, next_run_date, last_start_date, failure_count
  FROM user_scheduler_jobs
 WHERE job_name = 'JOB_PURGE_AUDIT_LOGS';

-- Result of past runs (empty until the first run)
SELECT log_date, status, error#, additional_info
  FROM user_scheduler_job_run_details
 WHERE job_name = 'JOB_PURGE_AUDIT_LOGS'
 ORDER BY log_date DESC;


-- ---------------------------------------------------------------------
-- ROLLBACK (commented out on purpose). Rows already purged do not return.
-- ---------------------------------------------------------------------
-- As SPOS:
-- BEGIN DBMS_SCHEDULER.DROP_JOB('JOB_PURGE_AUDIT_LOGS'); END;
-- /
-- DROP PROCEDURE purge_audit_logs;
--
-- As SYSTEM, only if SPOS did not have this privilege before:
-- REVOKE CREATE JOB FROM spos;
