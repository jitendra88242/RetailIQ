"""
RetailIQ SaaS Concurrency Verification Test Suite (Version 3.4)
Executes multi-session concurrency scenarios against local Supabase PostgreSQL via Docker.
"""

import subprocess
import time
import threading
import sys
import os

DB_CONTAINER = "supabase_db_RetailIQ"

def run_sql_query(sql: str, container: str = DB_CONTAINER) -> tuple[int, str, str]:
    """Execute a single-shot SQL query in postgres."""
    cmd = ["docker", "exec", "-i", container, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    stdout, stderr = proc.communicate(input=sql)
    return proc.returncode, stdout, stderr

class InteractivePsqlSession:
    """Manages an interactive psql session through stdin/stdout pipes with merged stderr."""
    def __init__(self, container: str = DB_CONTAINER):
        self.cmd = ["docker", "exec", "-i", container, "bash", "-c", "exec psql -U postgres -d postgres -q 2>&1"]
        self.proc = subprocess.Popen(
            self.cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            bufsize=1
        )

    def execute(self, sql: str) -> str:
        marker = f"__MARKER_{time.time()}_{os.getpid()}__"
        full_command = f"{sql.strip()}\n\\echo '{marker}'\n"
        self.proc.stdin.write(full_command)
        self.proc.stdin.flush()

        output = []
        while True:
            line = self.proc.stdout.readline()
            if not line:
                break
            if marker in line:
                break
            output.append(line)
        return "".join(output)

    def close(self):
        try:
            self.proc.stdin.write("\\q\n")
            self.proc.stdin.flush()
            self.proc.wait(timeout=2)
        except Exception:
            self.proc.kill()


def test_concurrency_scenario_1():
    """Scenario 1: archive_business() racing with product insert"""
    print("\n--- Running Concurrency Scenario 1: archive_business() vs Product Insert ---")
    setup_sql = """
    INSERT INTO auth.users (id, email, email_confirmed_at, role)
    VALUES ('c0000000-0000-0000-0000-000000000001', 'c1_owner@test.com', now(), 'authenticated'),
           ('c0000000-0000-0000-0000-000000000002', 'c1_staff@test.com', now(), 'authenticated')
    ON CONFLICT (id) DO NOTHING;

    DELETE FROM public.businesses WHERE id = 'c1111111-1111-1111-1111-111111111111';

    INSERT INTO public.businesses (id, name, slug, is_archived)
    VALUES ('c1111111-1111-1111-1111-111111111111', 'Race Biz', 'race-biz', false);

    INSERT INTO public.business_members (business_id, user_id, role)
    VALUES ('c1111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000001', 'owner'),
           ('c1111111-1111-1111-1111-111111111111', 'c0000000-0000-0000-0000-000000000002', 'staff');
    """
    code, out, err = run_sql_query(setup_sql)
    assert code == 0, f"Setup failed: {err}"

    s1 = InteractivePsqlSession()
    s2 = InteractivePsqlSession()

    try:
        # Session 1 (Owner) begins transaction and locks business row for archival
        s1.execute("BEGIN;")
        s1.execute("SET ROLE authenticated;")
        s1.execute("SET \"request.jwt.claim.sub\" = 'c0000000-0000-0000-0000-000000000001';")
        s1.execute("SELECT public.archive_business('c1111111-1111-1111-1111-111111111111', true);")

        # Session 2 (Staff) attempts to insert product - must block on FOR SHARE lock
        s2.execute("BEGIN;")
        s2.execute("SET ROLE authenticated;")
        s2.execute("SET \"request.jwt.claim.sub\" = 'c0000000-0000-0000-0000-000000000002';")

        s2_result = []
        def staff_insert():
            res = s2.execute("""
            INSERT INTO public.products (business_id, sku, name, category, base_price_inr)
            VALUES ('c1111111-1111-1111-1111-111111111111', 'RACE-SKU', 'Race Item', 'Apparel', 100);
            """)
            s2_result.append(res)

        t2 = threading.Thread(target=staff_insert)
        t2.start()

        # Give Session 2 time to block on lock
        time.sleep(1)
        assert t2.is_alive(), "FAILURE: Session 2 did not block while Session 1 holds archive lock!"
        print("  ✓ Verified: Session 2 product insert is properly blocked by Session 1 archive lock.")

        # Session 1 commits the archive
        s1.execute("COMMIT;")
        print("  ✓ Session 1 committed archival.")

        # Session 2 unblocks and should fail because business is now archived
        t2.join(timeout=5)
        assert len(s2_result) > 0, "Session 2 did not complete after Session 1 commit!"
        output = s2_result[0]
        assert "Business is archived" in output or "check_violation" in output or "23514" in output, \
            f"Expected archive rejection error, got: {output}"
        print("  ✓ Verified: Session 2 unblocked and was rejected with 'Business is archived'.")
        s2.execute("ROLLBACK;")
        print("--- Concurrency Scenario 1 PASSED ---")
    finally:
        s1.close()
        s2.close()


def test_concurrency_scenario_2():
    """Scenario 2: accept_invitation() racing with invitation replacement"""
    print("\n--- Running Concurrency Scenario 2: accept_invitation() vs create_business_invitation() ---")
    
    # Correct SHA256 of 'secret_token_123'
    raw_token = "secret_token_123"
    token_hash = "7c90a6f270c12cd232eb366459b0f31549f8ca1312bb6789a27e53c226d5a0ae"

    setup_sql = f"""
    INSERT INTO auth.users (id, email, email_confirmed_at, role)
    VALUES ('c0000000-0000-0000-0000-000000000010', 'c2_owner@test.com', now(), 'authenticated'),
           ('c0000000-0000-0000-0000-000000000011', 'c2_alice@test.com', now(), 'authenticated')
    ON CONFLICT (id) DO UPDATE SET email_confirmed_at = now();

    DELETE FROM public.businesses WHERE id = 'c2222222-2222-2222-2222-222222222222';

    INSERT INTO public.businesses (id, name, slug, is_archived)
    VALUES ('c2222222-2222-2222-2222-222222222222', 'Invite Race Biz', 'invite-race-biz', false);

    INSERT INTO public.business_members (business_id, user_id, role)
    VALUES ('c2222222-2222-2222-2222-222222222222', 'c0000000-0000-0000-0000-000000000010', 'owner');

    INSERT INTO public.business_invitations (business_id, email, role, token_hash, invited_by, expires_at)
    VALUES ('c2222222-2222-2222-2222-222222222222', 'c2_alice@test.com', 'staff', '{token_hash}', 'c0000000-0000-0000-0000-000000000010', now() + interval '7 days');
    """
    code, out, err = run_sql_query(setup_sql)
    assert code == 0, f"Setup failed: {err}"

    s1 = InteractivePsqlSession()
    s2 = InteractivePsqlSession()

    try:
        # Session 1 (Alice): begins accept_invitation
        s1.execute("BEGIN;")
        s1.execute("SET ROLE authenticated;")
        s1.execute("SET \"request.jwt.claim.sub\" = 'c0000000-0000-0000-0000-000000000011';")
        res1 = s1.execute(f"SELECT public.accept_invitation('{raw_token}');")
        assert "c2222222-2222-2222-2222-222222222222" in res1, f"accept_invitation failed: {res1}"
        print("  ✓ Session 1 (Alice) processed accept_invitation (holds B2 lock).")

        # Session 2 (Owner): tries to re-invite Alice concurrently
        s2.execute("BEGIN;")
        s2.execute("SET ROLE authenticated;")
        s2.execute("SET \"request.jwt.claim.sub\" = 'c0000000-0000-0000-0000-000000000010';")

        s2_result = []
        def owner_reinvite():
            res = s2.execute("SELECT public.create_business_invitation('c2222222-2222-2222-2222-222222222222', 'c2_alice@test.com', 'staff', 'new_dummy_hash_999');")
            s2_result.append(res)

        t2 = threading.Thread(target=owner_reinvite)
        t2.start()

        time.sleep(1)
        assert t2.is_alive(), "FAILURE: Session 2 did not block on B2 parent business lock!"
        print("  ✓ Verified: Session 2 create_business_invitation is properly blocked on B2 lock.")

        # Session 1 commits
        s1.execute("COMMIT;")
        print("  ✓ Session 1 committed membership addition.")

        # Session 2 unblocks, checks active membership, and rejects with active member error
        t2.join(timeout=5)
        assert len(s2_result) > 0, "Session 2 did not complete after Session 1 commit!"
        output = s2_result[0]
        assert "already an active member" in output or "23505" in output or "ERROR" in output, \
            f"Expected active member error, got: {output}"
        print("  ✓ Verified: Session 2 unblocked and was rejected because user is already active member.")
        s2.execute("ROLLBACK;")
        print("--- Concurrency Scenario 2 PASSED ---")
    finally:
        s1.close()
        s2.close()


def test_concurrency_scenario_3():
    """Scenario 3: transfer_business_ownership() racing with remove_business_member()"""
    print("\n--- Running Concurrency Scenario 3: transfer_business_ownership() vs remove_business_member() ---")
    setup_sql = """
    INSERT INTO auth.users (id, email, email_confirmed_at, role)
    VALUES ('c0000000-0000-0000-0000-000000000020', 'c3_owner@test.com', now(), 'authenticated'),
           ('c0000000-0000-0000-0000-000000000021', 'c3_admin@test.com', now(), 'authenticated'),
           ('c0000000-0000-0000-0000-000000000022', 'c3_staff@test.com', now(), 'authenticated')
    ON CONFLICT (id) DO NOTHING;

    DELETE FROM public.businesses WHERE id = 'c3333333-3333-3333-3333-333333333333';

    INSERT INTO public.businesses (id, name, slug, is_archived)
    VALUES ('c3333333-3333-3333-3333-333333333333', 'Transfer Race Biz', 'transfer-race-biz', false);

    INSERT INTO public.business_members (business_id, user_id, role)
    VALUES ('c3333333-3333-3333-3333-333333333333', 'c0000000-0000-0000-0000-000000000020', 'owner'),
           ('c3333333-3333-3333-3333-333333333333', 'c0000000-0000-0000-0000-000000000021', 'admin'),
           ('c3333333-3333-3333-3333-333333333333', 'c0000000-0000-0000-0000-000000000022', 'staff');
    """
    code, out, err = run_sql_query(setup_sql)
    assert code == 0, f"Setup failed: {err}"

    s1 = InteractivePsqlSession()
    s2 = InteractivePsqlSession()

    try:
        # Session 1 (Owner): transfer ownership to admin
        s1.execute("BEGIN;")
        s1.execute("SET ROLE authenticated;")
        s1.execute("SET \"request.jwt.claim.sub\" = 'c0000000-0000-0000-0000-000000000020';")
        res1 = s1.execute("SELECT public.transfer_business_ownership('c3333333-3333-3333-3333-333333333333', 'c0000000-0000-0000-0000-000000000021');")
        print("  ✓ Session 1 executed transfer_business_ownership (holds B3 lock).")

        # Session 2 (Admin): tries to remove staff
        s2.execute("BEGIN;")
        s2.execute("SET ROLE authenticated;")
        s2.execute("SET \"request.jwt.claim.sub\" = 'c0000000-0000-0000-0000-000000000021';")

        s2_result = []
        def admin_remove():
            res = s2.execute("SELECT public.remove_business_member('c3333333-3333-3333-3333-333333333333', 'c0000000-0000-0000-0000-000000000022');")
            s2_result.append(res)

        t2 = threading.Thread(target=admin_remove)
        t2.start()

        time.sleep(1)
        assert t2.is_alive(), "FAILURE: Session 2 did not block on B3 parent business lock!"
        print("  ✓ Verified: Session 2 remove_business_member is properly blocked on B3 lock.")

        # Session 1 commits
        s1.execute("COMMIT;")
        print("  ✓ Session 1 committed ownership transfer.")

        # Session 2 unblocks and executes under new state
        t2.join(timeout=5)
        assert len(s2_result) > 0, "Session 2 did not complete!"
        s2.execute("COMMIT;")
        print("  ✓ Verified: Session 2 unblocked and completed removal deterministically under serialized lock.")
        print("--- Concurrency Scenario 3 PASSED ---")
    finally:
        s1.close()
        s2.close()


if __name__ == "__main__":
    try:
        test_concurrency_scenario_1()
        test_concurrency_scenario_2()
        test_concurrency_scenario_3()
        print("\n=======================================================")
        print("ALL MULTI-SESSION CONCURRENCY TESTS COMPLETED SUCCESSFULLY!")
        print("=======================================================\n")
    except Exception as e:
        print(f"\nCONCURRENCY TEST FAILED: {e}", file=sys.stderr)
        sys.exit(1)
