#!/usr/bin/env python3
"""Move a reviewed local SQLite catalogue into the configured PostgreSQL app.

The target schema must already have been created with ``migrate_database.py``.
This command is intentionally offline with respect to the source: it reads a
local SQLite file, validates the complete feed through the app's normal import
boundary, and only then atomically replaces the target catalogue.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


REQUIRED_TABLES = {
    'devices', 'device_catalogue_metadata', 'device_offers',
    'benchmark_results', 'security_evidence', 'support_lifecycle',
}
SAMPLE_STATES = {'sample', 'fixture'}


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _open_read_only(database: str):
    path = Path(database).expanduser().resolve()
    if not path.is_file():
        raise ValueError(f'Source SQLite database does not exist: {path}')
    return sqlite3.connect(f'file:{path}?mode=ro', uri=True)


def _required_tables(connection):
    return {
        row[0] for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table'"
        )
    }


def _row_value(row, key, default=None):
    value = row[key]
    return default if value is None else value


def build_feed_from_sqlite(database: str, retrieved_at: str | None = None) -> dict:
    """Build a feed payload without contacting providers or the target DB."""
    connection = _open_read_only(database)
    connection.row_factory = sqlite3.Row
    try:
        missing = sorted(REQUIRED_TABLES - _required_tables(connection))
        if missing:
            raise ValueError('database is missing catalogue tables: ' + ', '.join(missing))

        device_rows = connection.execute('''
            SELECT d.*, m.source AS metadata_source, m.source_url AS metadata_source_url,
                   m.retrieved_at AS metadata_retrieved_at, m.price_checked_at,
                   m.availability AS metadata_availability, m.expires_at,
                   m.support_until AS metadata_support_until, m.warranty,
                   m.image_license, m.evidence_url, m.evidence_quality,
                   m.source_state AS metadata_source_state, m.source_license,
                   m.confidence, m.freshness_hours
            FROM devices d
            LEFT JOIN device_catalogue_metadata m ON m.device_id = d.id
            ORDER BY d.id
        ''').fetchall()
        if not device_rows:
            raise ValueError('source SQLite catalogue contains no devices')

        offers_by_device = {}
        for row in connection.execute('''
            SELECT device_id, provider, vendor, seller, url, affiliate_url,
                   product_identifier, condition, price, item_price, delivery_price,
                   total_price, currency, availability, stock_message, checked_at,
                   expires_at, source_url, source_license, is_affiliate, is_sponsored
            FROM device_offers ORDER BY device_id, total_price IS NULL, total_price, vendor
        '''):
            offers_by_device.setdefault(row['device_id'], []).append({
                'provider': row['provider'], 'vendor': row['vendor'], 'seller': row['seller'],
                'url': row['url'], 'affiliate_url': row['affiliate_url'],
                'product_identifier': row['product_identifier'], 'condition': row['condition'],
                'price': row['price'], 'item_price': row['item_price'],
                'delivery_price': row['delivery_price'], 'total_price': row['total_price'],
                'currency': row['currency'], 'availability': row['availability'],
                'stock_message': row['stock_message'], 'checked_at': row['checked_at'],
                'expires_at': row['expires_at'], 'source_url': row['source_url'],
                'source_license': row['source_license'],
                'is_affiliate': bool(row['is_affiliate']), 'is_sponsored': bool(row['is_sponsored']),
            })

        benchmarks_by_device = {}
        for row in connection.execute('SELECT * FROM benchmark_results ORDER BY device_id, tested_at DESC'):
            benchmarks_by_device.setdefault(row['device_id'], []).append({
                'suite': row['suite'], 'version': row['version'], 'workload': row['workload'],
                'score': row['score'], 'evidence_type': row['evidence_type'],
                'source_url': row['source_url'], 'licence': row['licence'],
                'tested_at': row['tested_at'], 'confidence': row['confidence'], 'notes': row['notes'],
            })

        security_by_device = {}
        for row in connection.execute('SELECT * FROM security_evidence ORDER BY device_id, checked_at DESC'):
            security_by_device.setdefault(row['device_id'], []).append({
                'provider': row['provider'], 'cve_id': row['cve_id'], 'cpe': row['cpe'],
                'kev_status': row['kev_status'], 'affected_version': row['affected_version'],
                'fixed_version': row['fixed_version'], 'source_url': row['source_url'],
                'checked_at': row['checked_at'], 'evidence_type': row['evidence_type'],
                'confidence': row['confidence'], 'summary': row['summary'],
            })

        support_by_device = {}
        for row in connection.execute('SELECT * FROM support_lifecycle ORDER BY device_id, checked_at DESC'):
            support_by_device.setdefault(row['device_id'], {
                'operating_system': row['operating_system'],
                'support_until': row['support_until'], 'patch_cadence': row['patch_cadence'],
                'source_url': row['source_url'], 'checked_at': row['checked_at'],
                'confidence': row['confidence'],
            })

        feed_time = retrieved_at or _utc_now()
        products = []
        for row in device_rows:
            metadata_source = _row_value(row, 'metadata_source', 'SQLite catalogue')
            product = {
                'name': row['name'], 'category': row['category'], 'brand': row['brand'],
                'model': row['model'], 'variant': row['variant'], 'mpn': row['mpn'],
                'gtin': row['gtin'], 'sku': row['sku'], 'region': row['region'] or 'GB',
                'release_date': row['release_date'], 'operating_system': row['operating_system'],
                'cpu_speed': row['cpu_speed'] or 0, 'ram': row['ram'] or 0,
                'storage': row['storage'] or 0, 'screen_size': row['screen_size'] or 0,
                'price': row['price'], 'availability': _row_value(row, 'metadata_availability', 'unknown'),
                'source': metadata_source, 'source_url': row['metadata_source_url'],
                'price_checked_at': row['price_checked_at'] or row['metadata_retrieved_at'] or feed_time,
                'expires_at': row['expires_at'], 'support_until': row['metadata_support_until'],
                'warranty': row['warranty'], 'image_url': row['image_url'],
                'image_license': row['image_license'], 'evidence_url': row['evidence_url'],
                'evidence_quality': row['evidence_quality'] or 'reviewed',
                'source_license': row['source_license'], 'confidence': row['confidence'] or 'medium',
                'freshness_hours': row['freshness_hours'],
                'source_state': row['metadata_source_state'] or row['source_state'] or 'reviewed',
                'offers': offers_by_device.get(row['id'], []),
                'benchmarks': benchmarks_by_device.get(row['id'], []),
                'security_evidence': security_by_device.get(row['id'], []),
                'support_lifecycle': support_by_device.get(row['id']),
            }
            products.append(product)
        return {'source': 'Approved SQLite catalogue migration', 'retrieved_at': feed_time, 'products': products}
    finally:
        connection.close()


def reject_sample_records(payload: dict) -> None:
    """Stop a hosted migration from promoting fixtures or sample rows."""
    for index, product in enumerate(payload.get('products') or [], start=1):
        state = str(product.get('source_state') or '').strip().lower()
        if state in SAMPLE_STATES:
            raise ValueError(f'product {index} is marked sample or fixture; reviewed data is required')


def main() -> int:
    parser = argparse.ArgumentParser(description='Migrate a reviewed SQLite catalogue to PostgreSQL')
    parser.add_argument('--source-database', required=True, help='Local SQLite database to read')
    parser.add_argument('--validate-only', action='store_true', help='Validate without writing PostgreSQL')
    parser.add_argument('--retrieved-at', help='Override the feed timestamp with an ISO-8601 value')
    args = parser.parse_args()
    try:
        if not os.environ.get('DATABASE_URL', '').strip():
            raise ValueError('DATABASE_URL is required for a PostgreSQL migration')
        payload = build_feed_from_sqlite(args.source_database, args.retrieved_at)
        reject_sample_records(payload)
        from app import replace_catalogue, validate_catalogue_feed

        products, source, source_url, retrieved_at = validate_catalogue_feed(payload)
        if not args.validate_only:
            replace_catalogue(products, source, source_url, retrieved_at)
        print(json.dumps({
            'status': 'validated' if args.validate_only else 'migrated',
            'products': len(products), 'source': source, 'retrieved_at': retrieved_at,
        }))
        return 0
    except (OSError, sqlite3.Error, ValueError, RuntimeError) as exc:
        print(f'Catalogue migration failed: {exc}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
