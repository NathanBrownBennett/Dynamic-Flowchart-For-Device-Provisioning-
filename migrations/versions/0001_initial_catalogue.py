"""Create the normalized DPT catalogue schema."""

from alembic import op
import sqlalchemy as sa


revision = '0001_initial_catalogue'
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'devices',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('name', sa.String(160), nullable=False),
        sa.Column('category', sa.String(60), nullable=False),
        sa.Column('cpu_speed', sa.Float()),
        sa.Column('ram', sa.Integer()),
        sa.Column('storage', sa.Integer()),
        sa.Column('screen_size', sa.Float()),
        sa.Column('price', sa.Float()),
        sa.Column('brand', sa.String(80)),
        sa.Column('model', sa.String(120)),
        sa.Column('variant', sa.String(160)),
        sa.Column('mpn', sa.String(120)),
        sa.Column('gtin', sa.String(80)),
        sa.Column('sku', sa.String(120)),
        sa.Column('region', sa.String(8), nullable=False, server_default='GB'),
        sa.Column('release_date', sa.Text()),
        sa.Column('operating_system', sa.String(80)),
        sa.Column('source_state', sa.String(24), nullable=False, server_default='sample'),
        sa.Column('image_url', sa.Text()),
    )
    for table in ('PersonalUseSoftware', 'StudentUseSoftware', 'WorkUseSoftware', 'GovernmentUseSoftware'):
        op.create_table(table, sa.Column('id', sa.Integer(), primary_key=True), sa.Column('Software', sa.Text()))
    op.create_table(
        'SecurityRecommendations',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('Recommendation', sa.Text()),
    )
    op.create_table(
        'device_catalogue_metadata',
        sa.Column('device_id', sa.Integer(), sa.ForeignKey('devices.id'), primary_key=True),
        sa.Column('source', sa.Text(), nullable=False),
        sa.Column('source_url', sa.Text()),
        sa.Column('retrieved_at', sa.Text(), nullable=False),
        sa.Column('price_checked_at', sa.Text()),
        sa.Column('availability', sa.Text(), nullable=False),
        sa.Column('expires_at', sa.Text()),
        sa.Column('support_until', sa.Text()),
        sa.Column('warranty', sa.Text()),
        sa.Column('image_license', sa.Text()),
        sa.Column('evidence_url', sa.Text()),
        sa.Column('evidence_quality', sa.Text(), nullable=False, server_default='unknown'),
        sa.Column('source_state', sa.Text(), nullable=False, server_default='sample'),
        sa.Column('source_license', sa.Text()),
        sa.Column('confidence', sa.Text(), nullable=False, server_default='unknown'),
        sa.Column('freshness_hours', sa.Integer()),
    )
    op.create_table(
        'device_offers',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('device_id', sa.Integer(), sa.ForeignKey('devices.id'), nullable=False),
        sa.Column('provider', sa.Text(), nullable=False, server_default='operator_feed'),
        sa.Column('vendor', sa.Text(), nullable=False),
        sa.Column('seller', sa.Text()),
        sa.Column('url', sa.Text(), nullable=False),
        sa.Column('affiliate_url', sa.Text()),
        sa.Column('product_identifier', sa.Text()),
        sa.Column('condition', sa.Text(), server_default='new'),
        sa.Column('price', sa.Float()),
        sa.Column('item_price', sa.Float()),
        sa.Column('delivery_price', sa.Float()),
        sa.Column('total_price', sa.Float()),
        sa.Column('currency', sa.String(3), nullable=False, server_default='GBP'),
        sa.Column('availability', sa.Text(), nullable=False, server_default='unknown'),
        sa.Column('stock_message', sa.Text()),
        sa.Column('checked_at', sa.Text(), nullable=False),
        sa.Column('expires_at', sa.Text()),
        sa.Column('source_url', sa.Text()),
        sa.Column('source_license', sa.Text()),
        sa.Column('is_affiliate', sa.Boolean(), nullable=False, server_default=sa.text('false')),
        sa.Column('is_sponsored', sa.Boolean(), nullable=False, server_default=sa.text('false')),
    )
    op.create_table(
        'benchmark_results',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('device_id', sa.Integer(), sa.ForeignKey('devices.id'), nullable=False),
        sa.Column('suite', sa.Text(), nullable=False),
        sa.Column('version', sa.Text()),
        sa.Column('workload', sa.Text()),
        sa.Column('score', sa.Float()),
        sa.Column('evidence_type', sa.Text(), nullable=False),
        sa.Column('source_url', sa.Text()),
        sa.Column('licence', sa.Text()),
        sa.Column('tested_at', sa.Text(), nullable=False),
        sa.Column('confidence', sa.Text(), nullable=False, server_default='unknown'),
        sa.Column('notes', sa.Text()),
    )
    op.create_table(
        'security_evidence',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('device_id', sa.Integer(), sa.ForeignKey('devices.id'), nullable=False),
        sa.Column('provider', sa.Text(), nullable=False),
        sa.Column('cve_id', sa.Text()),
        sa.Column('cpe', sa.Text()),
        sa.Column('kev_status', sa.Text()),
        sa.Column('affected_version', sa.Text()),
        sa.Column('fixed_version', sa.Text()),
        sa.Column('source_url', sa.Text()),
        sa.Column('checked_at', sa.Text(), nullable=False),
        sa.Column('evidence_type', sa.Text(), nullable=False),
        sa.Column('confidence', sa.Text(), nullable=False, server_default='unknown'),
        sa.Column('summary', sa.Text()),
    )
    op.create_table(
        'support_lifecycle',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('device_id', sa.Integer(), sa.ForeignKey('devices.id'), nullable=False),
        sa.Column('operating_system', sa.Text()),
        sa.Column('support_until', sa.Text()),
        sa.Column('patch_cadence', sa.Text()),
        sa.Column('source_url', sa.Text()),
        sa.Column('checked_at', sa.Text(), nullable=False),
        sa.Column('confidence', sa.Text(), nullable=False, server_default='unknown'),
    )
    op.create_table(
        'provider_runs',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('provider', sa.Text(), nullable=False),
        sa.Column('status', sa.Text(), nullable=False),
        sa.Column('started_at', sa.Text(), nullable=False),
        sa.Column('completed_at', sa.Text()),
        sa.Column('item_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('error_summary', sa.Text()),
        sa.Column('source_url', sa.Text()),
        sa.Column('provider_payload', sa.JSON()),
    )
    op.create_index('idx_devices_identity', 'devices', ['brand', 'model', 'region'])
    op.create_index('idx_devices_category_name', 'devices', ['category', 'name'])
    op.create_index('idx_device_offers_device_total_price', 'device_offers', ['device_id', 'total_price'])
    op.create_index('idx_device_offers_expiry', 'device_offers', ['expires_at'])
    op.create_index('idx_benchmark_device_tested', 'benchmark_results', ['device_id', 'tested_at'])
    op.create_index('idx_security_device_checked', 'security_evidence', ['device_id', 'checked_at'])
    op.create_index('idx_support_device_os', 'support_lifecycle', ['device_id', 'operating_system'])


def downgrade() -> None:
    for index, table in (
        ('idx_support_device_os', 'support_lifecycle'),
        ('idx_security_device_checked', 'security_evidence'),
        ('idx_benchmark_device_tested', 'benchmark_results'),
        ('idx_device_offers_expiry', 'device_offers'),
        ('idx_device_offers_device_total_price', 'device_offers'),
        ('idx_devices_category_name', 'devices'),
        ('idx_devices_identity', 'devices'),
    ):
        op.drop_index(index, table_name=table)
    for table in (
        'provider_runs', 'support_lifecycle', 'security_evidence', 'benchmark_results',
        'device_offers', 'device_catalogue_metadata', 'SecurityRecommendations',
        'GovernmentUseSoftware', 'WorkUseSoftware', 'StudentUseSoftware', 'PersonalUseSoftware', 'devices',
    ):
        op.drop_table(table)
