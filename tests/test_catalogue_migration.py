import sqlite3

import pytest


def _create_source_database(path, source_state='reviewed'):
    connection = sqlite3.connect(path)
    connection.executescript('''
        CREATE TABLE devices (
            id INTEGER PRIMARY KEY, name TEXT, category TEXT, cpu_speed REAL,
            ram INTEGER, storage INTEGER, screen_size REAL, price REAL,
            brand TEXT, model TEXT, variant TEXT, mpn TEXT, gtin TEXT, sku TEXT,
            region TEXT, release_date TEXT, operating_system TEXT,
            source_state TEXT, image_url TEXT
        );
        CREATE TABLE device_catalogue_metadata (
            device_id INTEGER, source TEXT, source_url TEXT, retrieved_at TEXT,
            price_checked_at TEXT, availability TEXT, expires_at TEXT,
            support_until TEXT, warranty TEXT, image_license TEXT,
            evidence_url TEXT, evidence_quality TEXT, source_state TEXT,
            source_license TEXT, confidence TEXT, freshness_hours INTEGER
        );
        CREATE TABLE device_offers (
            device_id INTEGER, provider TEXT, vendor TEXT, seller TEXT, url TEXT,
            affiliate_url TEXT, product_identifier TEXT, condition TEXT,
            price REAL, item_price REAL, delivery_price REAL, total_price REAL,
            currency TEXT, availability TEXT, stock_message TEXT,
            checked_at TEXT, expires_at TEXT, source_url TEXT, source_license TEXT,
            is_affiliate INTEGER, is_sponsored INTEGER
        );
        CREATE TABLE benchmark_results (
            device_id INTEGER, suite TEXT, version TEXT, workload TEXT,
            score REAL, evidence_type TEXT, source_url TEXT, licence TEXT,
            tested_at TEXT, confidence TEXT, notes TEXT
        );
        CREATE TABLE security_evidence (
            device_id INTEGER, provider TEXT, cve_id TEXT, cpe TEXT,
            kev_status TEXT, affected_version TEXT, fixed_version TEXT,
            source_url TEXT, checked_at TEXT, evidence_type TEXT,
            confidence TEXT, summary TEXT
        );
        CREATE TABLE support_lifecycle (
            device_id INTEGER, operating_system TEXT, support_until TEXT,
            patch_cadence TEXT, source_url TEXT, checked_at TEXT, confidence TEXT
        );
    ''')
    checked = '2026-09-01T12:00:00+00:00'
    connection.execute('''INSERT INTO devices VALUES
        (1, 'Acme Secure Laptop', 'laptop', 3.2, 16, 512, 14.0, 899,
         'Acme', 'Secure Laptop 1', 'GB', 'AC-1', '0000000000001', 'AC-1-GB',
         'GB', '2025-01-01', 'Windows 11', ?, 'https://images.example/acme.jpg')''',
        (source_state,))
    connection.execute('''INSERT INTO device_catalogue_metadata VALUES
        (1, 'Reviewed source', 'https://manufacturer.example/acme', ?, ?, 'in_stock', ?,
         '2030-01-01T00:00:00+00:00', '2 years', 'Manufacturer permission',
         'https://manufacturer.example/acme/specs', 'reviewed', ?, 'source terms', 'medium', 168)''',
        (checked, checked, '2026-09-08T12:00:00+00:00', source_state))
    connection.execute('''INSERT INTO device_offers VALUES
        (1, 'reviewed-feed', 'Acme Direct', 'Acme', 'https://shop.example/acme',
         'https://affiliate.example/acme', 'AC-1', 'new', 899, 899, 0, 899,
         'GBP', 'in_stock', 'Ships in 2 days', ?, ?, 'https://shop.example/acme',
         'vendor terms', 1, 0)''', (checked, '2026-09-02T12:00:00+00:00'))
    connection.execute('''INSERT INTO benchmark_results VALUES
        (1, 'DPT Bench', '1', 'office', 82, 'independent_published',
         'https://benchmark.example/acme', 'CC BY', ?, 'medium', 'Measured review')''', (checked,))
    connection.execute('''INSERT INTO security_evidence VALUES
        (1, 'NVD', 'CVE-2026-0001', 'cpe:2.3:o:acme:windows:11:*', 'known',
         '1', '2', 'https://nvd.nist.gov/vuln/detail/CVE-2026-0001', ?,
         'independent_published', 'medium', 'Fixed in current update')''', (checked,))
    connection.execute('''INSERT INTO support_lifecycle VALUES
        (1, 'Windows 11', '2030-01-01T00:00:00+00:00', 'monthly',
         'https://support.microsoft.com/windows', ?, 'medium')''', (checked,))
    connection.commit()
    connection.close()


def test_sqlite_catalogue_is_converted_to_feed_with_evidence_and_offers(tmp_path):
    from scripts.migrate_catalogue_to_postgres import build_feed_from_sqlite

    source = tmp_path / 'devices.db'
    _create_source_database(source)
    payload = build_feed_from_sqlite(str(source), retrieved_at='2026-09-01T13:00:00+00:00')

    assert payload['source'] == 'Approved SQLite catalogue migration'
    assert payload['products'][0]['brand'] == 'Acme'
    assert payload['products'][0]['offers'][0]['affiliate_url'] == 'https://affiliate.example/acme'
    assert payload['products'][0]['benchmarks'][0]['score'] == 82
    assert payload['products'][0]['security_evidence'][0]['cve_id'] == 'CVE-2026-0001'
    assert payload['products'][0]['support_lifecycle']['operating_system'] == 'Windows 11'


def test_sqlite_catalogue_migration_rejects_sample_records(tmp_path):
    from scripts.migrate_catalogue_to_postgres import build_feed_from_sqlite, reject_sample_records

    source = tmp_path / 'devices.db'
    _create_source_database(source, source_state='sample')
    payload = build_feed_from_sqlite(str(source), retrieved_at='2026-09-01T13:00:00+00:00')

    with pytest.raises(ValueError, match='sample or fixture'):
        reject_sample_records(payload)
