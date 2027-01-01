import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { fetchCatalogueStatus, fetchComparisons, fetchCriteria, fetchDevice, fetchDevices, fetchFirebaseAuthConfig, fetchProtectedImage, searchDevices, setAuthFailureHandler, setAuthTokenProvider } from './api'
import { initializeFirebaseAuth, observeFirebaseUser, signInWithEmail, signInWithGoogle, signOutFirebaseUser } from './firebaseClient'
import { clearAccessOnAuthStateError, verifyEntitlementForUser } from './session'
import './styles.css'

const initialFilters = {
  query: '', category: '', brand: '', operating_system: '', use_case: 'Personal',
  work_profile: 'general_office', price_min: 0, price_max: 3000,
  cpu_speed: 0, ram: 0, storage: 0, screen_size: 0, page_size: 50,
}

const fallbackCriteria = {
  categories: ['Laptops', 'PCs', 'Tablet'],
  brands: ['Apple', 'Dell', 'HP', 'Lenovo', 'Microsoft'],
  operating_systems: ['Windows 11', 'macOS', 'ChromeOS', 'Android', 'iPadOS', 'Linux'],
  work_profiles: [
    { id: 'general_office', label: 'General office' },
    { id: 'remote_worker', label: 'Remote worker' },
    { id: 'developer', label: 'Developer or technical user' },
    { id: 'privileged_admin', label: 'Privileged administrator' },
    { id: 'field_worker', label: 'Field or mobile worker' },
  ],
}

function routeFromHash() {
  const hash = window.location.hash.replace(/^#/, '')
  if (hash === 'about') return { view: 'about', id: null }
  if (hash === 'guide') return { view: 'guide', id: null }
  if (hash.startsWith('device/')) return { view: 'detail', id: Number(hash.split('/')[1]) || null }
  return { view: 'browse', id: null }
}

function scoreCopy(level, score) {
  if (score == null || level === 'Unrated') return 'There is not enough model-specific security and support evidence to give this device a responsible score yet.'
  if (level === 'Excellent') return `Strong baseline (${score}%). Good fit for most everyday setups.`
  if (level === 'Good') return `A sensible baseline (${score}%). Review the suggested controls before deployment.`
  if (level === 'Adequate') return `Usable with care (${score}%). Plan updates, encryption and account protection.`
  return `Extra care needed (${score}%). Check the risks before choosing this device.`
}

function scoreValue(score, suffix = '') {
  return score == null ? 'Awaiting evidence' : `${score}${suffix}`
}

function osLabel(value) {
  return value && value !== 'Unknown' ? value : 'OS not confirmed'
}

function cpuLabel(value) {
  return value && value !== 'Unknown' ? value : 'Processor not listed'
}

function descendingRated(first, second) {
  if (first == null && second == null) return 0
  if (first == null) return 1
  if (second == null) return -1
  return second - first
}

function freshnessLabel(catalogue) {
  if (!catalogue?.expires_at) return 'Freshness date not supplied'
  const expires = new Date(catalogue.expires_at)
  return expires < new Date() ? 'This price observation may be stale' : `Checked until ${catalogue.expires_at.slice(0, 10)}`
}

function formatPrice(offer) {
  const value = offer?.total_price ?? offer?.price
  if (value == null) return 'Price not verified'
  const prefix = offer.currency === 'GBP' ? '£' : `${offer.currency || ''} `
  return `${prefix}${Number(value).toLocaleString()}${offer.total_price_complete ? '' : ' + delivery if applicable'}`
}

function currentOffer(device) {
  return (device.offers || []).find((offer) => offer.total_price != null || offer.price != null)
}

function deviceRating(device, key) {
  const rating = device.ratings?.[key] || {}
  if (rating.score != null) return rating
  if (key === 'security') return { score: device.security?.score ?? null, label: device.security?.level || 'Unrated' }
  if (key === 'performance') return { score: device.benchmark?.overall_index ?? null, label: device.benchmark?.overall_index == null ? 'Unrated' : 'Rated' }
  return { score: null, label: rating.label || 'Unrated' }
}

function ratingBasis(device, key) {
  const completeness = device.evidence_completeness || {}
  const rating = deviceRating(device, key)
  if (rating.score != null) {
    if (key === 'security') return device.security?.rating_basis === 'local_fixture_estimate' ? 'Local test estimate' : 'OS, model evidence and support'
    if (key === 'performance') return device.benchmark?.rating_basis === 'local_fixture_estimate' ? 'Local test estimate' : 'Sourced benchmark'
    if (key === 'operating_system' || key === 'hardware') return device.security?.rating_basis === 'local_fixture_estimate' ? 'Local test estimate' : 'Security evidence basis'
  }
  if (key === 'security') {
    if (!completeness.explicit_operating_system) return 'OS not confirmed'
    if (!completeness.security_evidence) return 'Model security evidence missing'
    if (!completeness.support_lifecycle) return 'Support lifecycle missing'
    return 'Evidence not sufficient'
  }
  if (key === 'performance') return completeness.benchmark_evidence ? 'Benchmark not scoreable' : 'Sourced benchmark missing'
  if (key === 'operating_system') return 'Not independently assessed'
  return 'Not independently assessed'
}

function AssessmentTile({ label, rating, basis, compact = false }) {
  const score = rating?.score
  return <div className={`assessment-tile${compact ? ' assessment-tile-compact' : ''}`}>
    <span>{label}</span>
    <strong>{score == null ? 'Unrated' : `${score}/100`}</strong>
    <small>{score == null ? basis : `${rating.label || 'Rated'} · ${basis}`}</small>
  </div>
}

function AssessmentSummary({ device }) {
  return <section className="assessment-summary" aria-labelledby="assessment-summary-heading">
    <div className="assessment-heading"><div><span className="eyebrow">Device-specific assessment</span><h2 id="assessment-summary-heading">Ratings and evidence at a glance</h2></div><p>Scores are shown only when this exact device has the evidence needed to support them.</p></div>
    <div className="assessment-grid">
      <AssessmentTile label="Security" rating={deviceRating(device, 'security')} basis={ratingBasis(device, 'security')} />
      <AssessmentTile label="Performance" rating={deviceRating(device, 'performance')} basis={ratingBasis(device, 'performance')} />
      <AssessmentTile label="Operating system" rating={deviceRating(device, 'operating_system')} basis={ratingBasis(device, 'operating_system')} />
      <AssessmentTile label="Hardware" rating={deviceRating(device, 'hardware')} basis={ratingBasis(device, 'hardware')} />
    </div>
  </section>
}

function performanceImprovements(device) {
  const steps = ['Install current operating-system, firmware and vendor driver updates from official sources.', 'Remove unused startup apps and background services, then restart and check whether the slowdown remains.', 'Keep regular backups and leave enough free storage for updates, temporary files and recovery tools.']
  if (Number(device.ram) > 0 && Number(device.ram) <= 8) steps.push('This device has limited memory headroom: keep browser tabs and heavy apps under control before considering an upgrade or replacement.')
  if (Number(device.storage) > 0 && Number(device.storage) <= 256) steps.push('Storage is limited: archive large files and avoid filling the drive, because low free space can make updates and everyday work feel slower.')
  return steps
}

function hardwareSignals(device) {
  const ram = Number(device.ram)
  const storage = Number(device.storage)
  const cpu = Number(device.cpu_speed)
  return [
    ['Memory headroom', ram <= 0 ? 'Not assessed' : ram <= 8 ? 'Limited' : ram < 16 ? 'Moderate' : 'Comfortable', ram <= 0 ? 'RAM is not listed.' : `${ram} GB listed; this suggests ${ram <= 8 ? 'lighter multitasking' : ram < 16 ? 'everyday multitasking' : 'more comfortable multitasking'}.`],
    ['Storage headroom', storage <= 0 ? 'Not assessed' : storage <= 128 ? 'Tight' : storage < 512 ? 'Moderate' : 'Comfortable', storage <= 0 ? 'Storage is not listed.' : `${storage} GB listed; leave free space for updates, recovery and working files.`],
    ['CPU context', cpu <= 0 ? 'Not assessed' : cpu < 3 ? 'Everyday work' : 'More headroom', cpu <= 0 ? 'Processor speed is not listed.' : `${cpu} GHz listed; sustained heavy workloads still need a real benchmark.`],
  ]
}

function HardwareSignals({ device }) {
  return <section className="comparison-box hardware-signals"><h2>Hardware fit indicators</h2><p className="small-note">Derived from the listed specifications only. These indicators help explain likely trade-offs; they are not benchmark results or a guarantee of performance.</p><div className="signal-grid">{hardwareSignals(device).map(([label, value, explanation]) => <div className="signal" key={label}><span>{label}</span><strong>{value}</strong><small>{explanation}</small></div>)}</div></section>
}

function specValue(value, unit, unknownLabel) {
  return Number(value) > 0 ? `${value} ${unit}` : unknownLabel
}

function catalogueStateLabel(status) {
  if (status?.catalogue_state === 'current' && status?.catalogue_mode === 'retailer_observation') return 'Current retailer observations'
  const labels = { current: 'Current provider feed', partial: 'Catalogue current · prices incomplete', sample: 'Local fixture mode', stale: 'Catalogue needs refresh', unavailable: 'Live catalogue unavailable', empty: 'No live catalogue loaded' }
  return labels[status?.catalogue_state] || 'Evidence status loading'
}

function coverageText(value, total) {
  if (!total) return '0 of 0'
  return `${value || 0} of ${total}`
}

function DataQualityPanel({ status }) {
  const quality = status?.data_quality
  const counts = quality?.counts
  if (!counts) return null
  const metrics = [
    ['Current offers', coverageText(counts.products_with_current_offer, counts.products)],
    ['Two or more vendors', coverageText(counts.products_with_two_current_vendors, counts.products)],
    ['Security evidence', coverageText(counts.products_with_valid_security_evidence, counts.products)],
    ['Benchmarks', coverageText(counts.products_with_valid_benchmark, counts.products)],
    ['Support lifecycle', coverageText(counts.products_with_valid_support, counts.products)],
  ]
  return <section className="coverage-panel" aria-labelledby="coverage-heading">
    <div className="coverage-heading"><div><span className="eyebrow">Data quality</span><h2 id="coverage-heading">What the comparison can prove today</h2></div><strong className={quality.release_ready ? 'coverage-ready' : 'coverage-pending'}>{quality.release_ready ? 'Evidence gates passed' : 'Evidence gaps visible'}</strong></div>
    <p className="small-note">The catalogue contains {counts.products} product records. A device is only numerically rated when the matching evidence is attached; missing evidence is not treated as a zero.</p>
    <div className="coverage-grid">{metrics.map(([label, value]) => <div className="coverage-metric" key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
    {!quality.release_ready && quality.issues?.length ? <ul className="coverage-issues">{quality.issues.slice(0, 3).map((issue) => <li key={issue}>{issue}</li>)}</ul> : null}
  </section>
}

function offerFreshness(offer) {
  if (!offer.checked_at) return 'No check date'
  if (offer.expires_at && new Date(offer.expires_at) < new Date()) return 'Price may be stale'
  return `Checked ${offer.checked_at.slice(0, 10)}`
}

const baselineHardening = {
  'Windows 11': [
    ['Install updates', 'Open Windows Update and install system, driver and security updates. Restart when asked.', 'The update screen should show that no important updates are waiting.'],
    ['Turn on device encryption', 'Turn on BitLocker or Device encryption and save the recovery key in a separate, trusted place.', 'Check that encryption is shown as on and that the recovery key is safely available.'],
    ['Use a standard account every day', 'Keep a separate administrator account for setup and maintenance. Use a standard account for normal work.', 'A normal work session should not need administrator approval for routine tasks.'],
    ['Protect sign-in and web use', 'Turn on Windows Security, the firewall and SmartScreen. Use MFA for Microsoft and administrator accounts.', 'Windows Security should show no unresolved warnings and MFA should be enabled on important accounts.'],
  ],
  macOS: [
    ['Install updates', 'Open System Settings > General > Software Update and install available macOS and security updates.', 'Software Update should confirm that the Mac is up to date.'],
    ['Turn on FileVault', 'Open System Settings > Privacy & Security > FileVault and enable disk encryption. Store the recovery method safely.', 'FileVault should show as on before important files are stored locally.'],
    ['Use a standard account every day', 'Keep administrator access for setup and maintenance, and use a separate everyday account.', 'Routine work should not require an administrator password.'],
    ['Turn on the firewall and MFA', 'Enable the built-in firewall and two-factor authentication for the Apple Account and other important services.', 'The firewall should be on and account security settings should show two-factor authentication enabled.'],
  ],
  Android: [
    ['Install system and app updates', 'Open Settings > System update and Google Play system update, then update apps through the approved app store.', 'The update screens should show current dates or no update waiting.'],
    ['Use a strong screen lock', 'Use a long PIN or password and enable biometrics only as a convenience alongside it.', 'Lock the device and confirm it requires the chosen lock before showing data.'],
    ['Check app safety and permissions', 'Keep Play Protect on, remove apps you do not need and review camera, microphone, location and contacts permissions.', 'Play Protect should report no unresolved issues and sensitive permissions should be intentional.'],
    ['Protect the account', 'Turn on multi-factor authentication for the Google Account and use the device-finding feature if appropriate.', 'Account security should show MFA enabled and the device should appear in the approved device list.'],
  ],
  iPadOS: [
    ['Install iPadOS updates', 'Open Settings > General > Software Update and install available security updates.', 'Software Update should confirm that the iPad is current.'],
    ['Use a strong passcode', 'Set a long passcode in Face ID & Passcode or Touch ID & Passcode settings.', 'Lock the iPad and confirm it requires the passcode before showing data.'],
    ['Review apps and permissions', 'Remove apps you do not need and review access to location, photos, camera, microphone and contacts.', 'Each sensitive permission should have a clear reason and an owner.'],
    ['Protect the Apple Account', 'Turn on two-factor authentication and keep Find My enabled where the organisation permits it.', 'Account settings should show two-factor authentication and the iPad should be visible to the owner.'],
  ],
  ChromeOS: [
    ['Install ChromeOS updates', 'Open Settings > About ChromeOS and install the latest update.', 'The device should report that ChromeOS is up to date.'],
    ['Use a strong sign-in', 'Use a strong account password, screen lock and MFA. Do not share the account with another person.', 'Lock the device and confirm it needs the expected sign-in.'],
    ['Keep Verified Boot and apps tidy', 'Do not disable Verified Boot. Remove extensions and apps that are not needed or approved.', 'The device should start normally without a Verified Boot warning.'],
    ['Review account recovery', 'Make sure the recovery email, MFA method and device ownership are controlled by the right person or organisation.', 'A second authorised person should know how to recover the account without receiving your password.'],
  ],
}

function HardeningSteps({ device }) {
  const steps = baselineHardening[device.os] || [
    ['Confirm the operating system', 'Check the exact OS and version in the device settings before applying OS-specific instructions.', 'Record the version and confirm it is still supported by the manufacturer.'],
    ['Install updates', 'Use the built-in updater and the manufacturer’s official support page. Avoid download links from adverts or unknown sites.', 'The updater should show no important security update waiting.'],
    ['Turn on encryption and a screen lock', 'Enable the device’s built-in storage encryption and use a strong PIN or password.', 'Lock the device and verify that stored files are not available without the lock.'],
    ['Separate everyday and administrator access', 'Use a standard account for normal work and reserve administrator access for maintenance.', 'Routine browsing and document work should not need elevated access.'],
  ]
  return <section className="guidance-block hardening-block"><h2>Practical hardening steps</h2><p className="small-note">These are safe baseline actions, not a guarantee. Menu names can vary by version. For an unknown OS, confirm the exact model and operating system first.</p><ol className="hardening-steps">{steps.map(([title, action, check]) => <li key={title}><strong>{title}</strong><span>{action}</span><small><b>Check:</b> {check}</small></li>)}</ol></section>
}

function MacDexSecOnboarding({ device }) {
  if (device.os !== 'macOS') return null
  return <section className="mac-audit-card" aria-labelledby="mac-audit-heading">
    <div className="mac-audit-heading"><span className="mac-audit-mark" aria-hidden="true">⌁</span><div><span className="eyebrow">Included Mac security check</span><h2 id="mac-audit-heading">Audit your Mac when it arrives.</h2></div></div>
    <p>MacDexSec is BStudioB’s free, read-only Mac audit. Run phases 1–4 after the first macOS update and before adding important data. It checks settings, persistence, permissions and other security signals, then creates a private spreadsheet of findings.</p>
    <ol className="mac-audit-steps"><li>Update macOS and complete the initial setup.</li><li>Download MacDexSec for your Mac from BStudioB.</li><li>Run the audit, review ranked findings and investigate anything you do not recognise.</li></ol>
    <div className="mac-audit-actions"><a className="primary" href="https://bstudiob.co.uk/macdexsec.html#downloads" target="_blank" rel="noopener noreferrer">Get MacDexSec <span aria-hidden="true">↗</span></a><span>Apple Silicon app or Python source for other Macs. Reports stay on your Mac unless you choose to share them.</span></div>
    <p className="mac-audit-limit">A clean report does not prove a device is safe. Phase 5 uses separate Recovery and offline checks when deeper assurance is needed.</p>
  </section>
}

function VendorOffers({ device }) {
  const offers = device.offers || []
  if (!offers.length) return <section className="comparison-box vendor-box"><div className="section-heading"><div><h3>Where to buy</h3><p className="small-note">No approved live vendor price feed is attached to this device yet.</p></div></div><div className="retailer-list">{(device.vendor_links || []).map((vendor) => <a key={vendor.vendor} href={vendor.url} target="_blank" rel="noreferrer noopener">Search {vendor.vendor}</a>)}</div><p className="small-note vendor-warning">These are vendor search links, not verified offers, so they are not ranked by price.</p></section>
  return <section className="comparison-box vendor-box"><div className="section-heading"><div><h3>Vendor offers</h3><p className="small-note">Observed offers are sorted by total known cost. Verify stock and final price on the retailer site.</p></div><span className="offer-count">{offers.length} checked</span></div>{offers.length === 1 && <p className="small-note vendor-warning">Only one approved or observed vendor offer is available for this device right now, so this is not a full market comparison.</p>}<div className="offer-list">{offers.map((offer, index) => <a className="offer-row" key={`${offer.vendor}-${offer.url}`} href={offer.url} target="_blank" rel={offer.is_affiliate ? 'sponsored noreferrer noopener' : 'noreferrer noopener'}><span className="offer-rank">{index + 1}</span><span className="offer-vendor"><strong>{offer.vendor}</strong><small>{offer.availability} · {offerFreshness(offer)}{offer.is_affiliate ? ' · affiliate link' : ''}{offer.is_sponsored ? ' · sponsored' : ''}</small></span><strong className="offer-price">{formatPrice(offer)} <span>↗</span></strong></a>)}</div><p className="small-note affiliate-note">If a future offer is marked as an affiliate link, it may earn BStudioB a commission. It does not buy a higher ranking; price and evidence labels remain separate.</p></section>
}

function DeviceImage({ device, variant = 'card' }) {
  const [failed, setFailed] = useState(false)
  const [imageSource, setImageSource] = useState(null)
  const placeholderRef = useRef(null)
  useEffect(() => {
    setFailed(false)
    setImageSource(null)
    if (!device.image) return undefined

    let active = true
    let objectUrl = null
    let observer = null
    const controller = new AbortController()
    const loadImage = () => {
      fetchProtectedImage(device.image, { signal: controller.signal })
        .then((blob) => {
          if (!active) return
          objectUrl = URL.createObjectURL(blob)
          setImageSource(objectUrl)
        })
        .catch((error) => {
          if (active && error?.name !== 'AbortError') setFailed(true)
        })
    }

    if (variant === 'card' && typeof IntersectionObserver !== 'undefined' && placeholderRef.current) {
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          loadImage()
        }
      })
      observer.observe(placeholderRef.current)
    } else {
      loadImage()
    }

    return () => {
      active = false
      observer?.disconnect()
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [device.image, variant])
  const className = `device-image device-image-${variant}`
  if (!device.image || failed) {
    return <div className={`${className} device-image-placeholder`} role="img" aria-label={`Product image unavailable for ${device.name}`}><span aria-hidden="true">▣</span><small>Image unavailable</small></div>
  }
  if (!imageSource) {
    return <div ref={placeholderRef} className={`${className} device-image-placeholder device-image-loading`} role="img" aria-label={`Loading product image for ${device.name}`}><span aria-hidden="true">▣</span><small>Loading image…</small></div>
  }
  return <img className={className} src={imageSource} alt={`${device.name} product image`} onError={() => setFailed(true)} />
}

function DeviceCard({ device, onSelect }) {
  const score = device.security?.score ?? null
  const level = device.security?.level || 'Unrated'
  const offer = currentOffer(device)
  const openDevice = () => onSelect(device.id)
  const handleKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openDevice()
    }
  }
  return <article className="device-card" role="button" tabIndex="0" aria-label={`Review ${device.name}`} onClick={openDevice} onKeyDown={handleKeyDown}>
    <DeviceImage device={device} />
    <div className="device-card-top">
      <div><span className="eyebrow">{device.category}</span><h3>{device.name}</h3></div>
      <span className={`score score-${level.toLowerCase()}`}>{scoreValue(score, '%')}</span>
    </div>
    <p className="muted">{osLabel(device.os)} · {specValue(device.ram, 'GB RAM', 'RAM not listed')} · {specValue(device.storage, 'GB storage', 'Storage not listed')}</p>
    <p className="plain-score"><strong>{score == null ? 'Security not rated.' : `${level} security baseline.`}</strong> {scoreCopy(level, score)}</p>
    <div className="card-assessments" aria-label="Device ratings">
      <AssessmentTile compact label="Security" rating={deviceRating(device, 'security')} basis={ratingBasis(device, 'security')} />
      <AssessmentTile compact label="Performance" rating={deviceRating(device, 'performance')} basis={ratingBasis(device, 'performance')} />
    </div>
    <p className="small-note">{device.catalogue?.source || 'Source unavailable'} · {freshnessLabel(device.catalogue)}</p>
    <div className="card-footer"><strong>{offer ? formatPrice(offer) : 'Price not currently verified'}</strong><button onClick={(event) => { event.stopPropagation(); openDevice() }}>Review device</button></div>
  </article>
}

function Metric({ label, value }) {
  return <span className="metric"><small>{label}</small><strong>{value}</strong></span>
}

function DetailTabs({ active, onChange }) {
  return <div className="detail-tabs" role="tablist" aria-label="Device review sections">
    {[['overview', 'Overview'], ['security', 'Security'], ['performance', 'Performance'], ['vendors', 'Vendors']].map(([id, label], index, tabs) => <button key={id} id={`detail-tab-${id}`} role="tab" aria-controls={`detail-panel-${id}`} aria-selected={active === id} tabIndex={active === id ? 0 : -1} className={active === id ? 'active' : ''} onClick={() => onChange(id)} onKeyDown={(event) => { const offset = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : event.key === 'Home' ? -index : event.key === 'End' ? tabs.length - index - 1 : 0; if (!offset) return; event.preventDefault(); const next = tabs[(index + offset + tabs.length) % tabs.length][0]; onChange(next); requestAnimationFrame(() => document.getElementById(`detail-tab-${next}`)?.focus()) }}>{label}</button>)}
  </div>
}

function DeviceDetail({ device, comparisons, context, detailTab, onTabChange, onCompare, onBack }) {
  const security = device.security || {}
  const benchmark = device.benchmark || {}
  const tools = device.debloat_tools || []
  const catalogue = device.catalogue || {}
  const downloadSummary = () => {
    const summary = [
      `Device Provisioning Toolkit decision summary`, `Device: ${device.name}`,
      `Context: ${context.use_case}${context.work_profile ? ` · ${context.work_profile}` : ''}`,
      `Security: ${scoreValue(security.score, '%')} · ${security.level || 'Unrated'}`,
      `Performance index: ${scoreValue(benchmark.overall_index, '/100')}`,
      `Lowest observed price: ${currentOffer(device) ? formatPrice(currentOffer(device)) : 'not currently observed'}`,
      `Catalogue source: ${catalogue.source || 'unknown'}`, `Retrieved: ${catalogue.retrieved_at || 'unknown'}`, `Expires: ${catalogue.expires_at || 'unknown'}`,
      ...(device.os === 'macOS' ? ['', 'After purchase: Update macOS, then run the free, read-only MacDexSec audit on the Mac. Review its local spreadsheet before adding important data.', 'MacDexSec download: https://bstudiob.co.uk/macdexsec.html#downloads'] : []),
      '', 'Limitations:', ...(security.limitations || ['Heuristic comparison only.']), '', 'Review the source and organisation requirements before purchase or deployment.',
    ].join('\n')
    const blob = new Blob([summary], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a'); link.href = url; link.download = `device-decision-${device.id}.txt`; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url)
  }
  return <section className="detail-view" aria-labelledby="device-review-heading">
    <div className="back-row"><button className="back-button" onClick={onBack}>← Back to recommendations</button><span className="eyebrow">Device review</span></div>
    <div className="detail-hero"><DeviceImage device={device} variant="detail" /><div className="detail-title"><div><h1 id="device-review-heading" className={device.name.length > 90 ? 'long-title' : ''}>{device.name}</h1><p className="lead">{osLabel(device.os)} · {cpuLabel(device.cpu_vendor)} · {device.category}</p><p className="image-note">Retailer product image · verify the exact colour and configuration on the vendor page.</p></div><button className="secondary" onClick={downloadSummary}>Download summary</button></div></div>
    <div className="context-row"><div className="context-pill">Recommendation for: <strong>{context.use_case === 'Work' ? 'Business' : context.use_case}</strong>{context.work_profile && context.use_case === 'Work' ? ` · ${context.work_profile.replaceAll('_', ' ')}` : ''}</div><span className="freshness-note">{catalogue.source || 'Source unavailable'} · {freshnessLabel(catalogue)}</span></div>
    <div className="metric-row"><Metric label="Security score" value={`${scoreValue(security.score, '%')} · ${security.level || 'Unrated'}`} /><Metric label="Performance score" value={scoreValue(benchmark.overall_index, '/100')} /><Metric label="Lowest observed price" value={currentOffer(device) ? formatPrice(currentOffer(device)) : 'Not observed'} /><Metric label="Memory" value={specValue(device.ram, 'GB', 'Not listed')} /><Metric label="Storage" value={specValue(device.storage, 'GB', 'Not listed')} /></div>
    <AssessmentSummary device={device} />
    <MacDexSecOnboarding device={device} />
    <DetailTabs active={detailTab} onChange={onTabChange} />
    <div className="detail-content" id={`detail-panel-${detailTab}`} role="tabpanel" aria-labelledby={`detail-tab-${detailTab}`} tabIndex="0">
      {detailTab === 'overview' && <div className="detail-column overview-column">
        <section className="guidance-block"><h2>What this means</h2><p>{device.experience?.summary || scoreCopy(security.level, security.score)}</p><div className="rating-strip"><span>OS <strong>{scoreValue(security.os_rating)}</strong></span><span>Hardware <strong>{scoreValue(security.hardware_rating)}</strong></span><span>Performance <strong>{scoreValue(benchmark.overall_index)}</strong></span></div><p className="small-note">{device.experience?.os_context || 'Scores are a practical comparison aid, not certification.'}</p></section>
        <section className="comparison-box"><h2>Evidence and limits</h2><p className="small-note">Evidence quality: <strong>{security.evidence_quality || catalogue.evidence_quality || 'unknown'}</strong> · Score version: {security.score_version || 'not supplied'}</p><ul>{(security.limitations || []).slice(0, 3).map((item, index) => <li key={index}>{item}</li>)}</ul><button className="text-button" onClick={() => onTabChange('security')}>See full security evidence →</button></section>
        <section className="comparison-box alternatives"><div className="section-heading"><div><h2>Similar choices</h2><p className="small-note">Compare nearby options with similar price and performance.</p></div><button className="secondary" onClick={onCompare}>Find alternatives</button></div>{comparisons.length ? <div className="mini-grid">{comparisons.map(item => <div className="mini-card" key={item.id}><strong>{item.name}</strong><span>£{item.price} · {scoreValue(item.security?.score, '%')} security</span></div>)}</div> : <p className="small-note">Choose “Find alternatives” to load comparisons.</p>}</section>
      </div>}
      {detailTab === 'security' && <div className="detail-column"><section className="guidance-block"><h2>Security score breakdown</h2>{security.score == null ? <div className="pending-score"><strong>No responsible score yet</strong><p>This device needs an explicit operating system, model-specific security evidence and a support lifecycle before it can be scored. Its hardware specifications are not a substitute for security evidence.</p><div className="evidence-checklist"><span className={device.evidence_completeness?.explicit_operating_system ? 'complete' : ''}>OS identity {device.evidence_completeness?.explicit_operating_system ? 'confirmed' : 'needed'}</span><span className={device.evidence_completeness?.security_evidence ? 'complete' : ''}>Model evidence {device.evidence_completeness?.security_evidence ? 'attached' : 'needed'}</span><span className={device.evidence_completeness?.support_lifecycle ? 'complete' : ''}>Support lifecycle {device.evidence_completeness?.support_lifecycle ? 'attached' : 'needed'}</span></div></div> : <div className="factor-list">{(security.score_factors || []).map((factor) => <div className="factor-row" key={factor.id}><span><strong>{factor.label}</strong><small>{factor.explanation}</small></span><b className={factor.points < 0 ? 'negative' : ''}>{factor.points > 0 ? '+' : ''}{factor.points}</b></div>)}</div>}</section><section className="guidance-block"><h2>Do these things first</h2><ul>{(security.recommendations?.settings || []).slice(0, 8).map((item, index) => <li key={index}>{item}</li>)}</ul></section><HardeningSteps device={device} /><section className="guidance-block"><h2>Risks to understand</h2>{(security.findings || []).length ? <ul>{security.findings.slice(0, 6).map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>No specific risk was flagged by the current rules. Keep the normal update, encryption and account-safety steps.</p>}</section><section className="comparison-box"><h2>Security evidence</h2>{device.security_evidence?.length ? <ul>{device.security_evidence.slice(0, 8).map((item) => <li key={`${item.provider}-${item.cve_id}-${item.checked_at}`}>{item.cve_id || item.provider}: {item.summary || 'security evidence recorded'} · {item.confidence}</li>)}</ul> : <p className="small-note">No model-specific vulnerability evidence is attached, so no security score is shown.</p>}</section></div>}
      {detailTab === 'performance' && <div className="detail-column"><section className="comparison-box"><h2>Performance at a glance</h2><div className="benchmark-grid"><Metric label="Overall" value={scoreValue(benchmark.overall_index, '/100')} /><Metric label="CPU" value={scoreValue(benchmark.cpu_index, '/100')} /><Metric label="Memory" value={scoreValue(benchmark.memory_index, '/100')} /><Metric label="Storage" value={scoreValue(benchmark.storage_index, '/100')} /></div><p className="small-note">Evidence state: {device.data_quality?.benchmark_state || 'unknown'}. A performance rating appears only when a sourced benchmark is attached; the known specifications below are not a benchmark.</p>{device.benchmark_evidence?.length ? <ul>{device.benchmark_evidence.slice(0, 5).map((item) => <li key={`${item.suite}-${item.tested_at}`}>{item.suite} {item.version || ''}: {item.score ?? 'unscored'} · {item.evidence_type}{item.source_url && <> · <a href={item.source_url} target="_blank" rel="noreferrer noopener">source</a></>}</li>)}</ul> : <p className="small-note">No independent benchmark record is attached, so no performance score is shown.</p>}<div className="known-specs"><h3>What the known specifications suggest</h3><ul><li>Processor: {cpuLabel(device.cpu_vendor)}{device.cpu_speed ? ` at ${device.cpu_speed} GHz` : ' · speed not listed'}</li><li>Memory: {specValue(device.ram, 'GB', 'not listed')}</li><li>Storage: {specValue(device.storage, 'GB', 'not listed')}</li></ul></div></section><HardwareSignals device={device} /><section className="comparison-box"><h2>Improve performance</h2><p className="small-note">These are practical improvements for this device profile, not guaranteed benchmark gains.</p><ol className="improvement-steps">{performanceImprovements(device).map((item, index) => <li key={index}>{item}</li>)}</ol>{device.experience?.strengths?.length ? <ul><li><strong>Likely strengths:</strong> {device.experience.strengths.join(' · ')}</li></ul> : null}{device.experience?.tradeoffs?.length ? <p className="small-note"><strong>Plan for:</strong> {device.experience.tradeoffs.join(' · ')}</p> : null}{tools.length ? <div className="tool-list">{tools.slice(0, 4).map((tool, index) => <a key={index} href={tool.url} target="_blank" rel="noreferrer noopener"><strong>{tool.name}</strong><span>{tool.description}</span></a>)}</div> : null}</section></div>}
      {detailTab === 'vendors' && <div className="detail-column"><VendorOffers device={device} /><section className="comparison-box"><h2>Support and ownership</h2><p className="small-note">Support until: {catalogue.support_until || 'not supplied'} · Warranty: {catalogue.warranty || 'not supplied'} · Image licence: {catalogue.image_license || 'not supplied'}</p></section></div>}
    </div>
  </section>
}

function About() {
  return <section className="about-view">
    <div className="about-hero">
      <div className="about-hero-copy"><span className="eyebrow">Why DPT exists</span><h1>Buying a device is also a security decision.</h1><p className="lead">The Device Provisioning Toolkit grew from an investigation into how people choose hardware, configure it and live with the security consequences afterwards.</p><div className="about-actions"><a className="primary" href="#browse">Browse the catalogue <span>→</span></a><a className="secondary" href="#guide">Understand the scoring</a></div></div>
      <div className="about-mark-panel"><img src="/dpt-mark.svg" alt="Device Provisioning Toolkit shield mark" /><strong>Evidence before confidence.</strong><span>Plain-English guidance for home, business and public-sector decisions.</span></div>
    </div>
    <div className="about-grid">
      <article><span className="about-icon">01</span><h2>What the investigation found</h2><p>Device choice is often reduced to price and headline specifications. That leaves important questions unanswered: how long will it receive updates, what controls are available, and what will the user need to do after opening the box?</p></article>
      <article><span className="about-icon">02</span><h2>What DPT adds</h2><p>DPT joins procurement, hardware context and secure provisioning. It separates known facts from missing evidence, explains trade-offs in ordinary language and gives practical first steps for improving a device.</p></article>
      <article><span className="about-icon">03</span><h2>Who it is for</h2><p>Domestic users get a simpler way to compare sensible choices. Businesses get a starting point for repeatable setup. Public-sector teams get a transparent evidence checklist rather than an unexplained “best” badge.</p></article>
      <article><span className="about-icon">04</span><h2>What it will not hide</h2><p>A missing benchmark, support lifecycle or model-specific security record is shown as missing. DPT does not turn a retailer title into a security score, and it does not present an observation as an authorised retailer feed.</p></article>
    </div>
    <section className="about-method"><div><span className="eyebrow">The decision model</span><h2>From “what should I buy?” to “how do I run it safely?”</h2></div><div className="method-flow"><span>Choose your context</span><b>→</b><span>Compare evidence</span><b>→</b><span>Understand trade-offs</span><b>→</b><span>Harden before use</span></div></section>
    <div className="notice guide-note"><strong>Read the evidence labels.</strong><p>Prices and availability can change. Ratings only appear when the required evidence is attached. This is decision support, not certification or a substitute for an organisation’s own risk assessment.</p></div>
  </section>
}

function Guide() {
  return <section className="guide-view"><div className="view-heading"><span className="eyebrow">How the toolkit works</span><h1>Simple decisions, clearly explained.</h1><p className="lead">The toolkit helps you narrow a device choice, then shows what is known and what still needs evidence.</p></div><div className="guide-grid"><article><span className="guide-number">1</span><h2>Choose your situation</h2><p>Home, business or public-sector use changes the risks and priorities. Start with the situation that best matches the device.</p></article><article><span className="guide-number">2</span><h2>Compare the shortlist</h2><p>Rated devices are ranked by your chosen priority. Unrated devices remain visible but are never treated as having a zero score.</p></article><article><span className="guide-number">3</span><h2>Review the evidence</h2><p>A security rating requires an explicit OS, model-specific security evidence and a support lifecycle. A performance rating requires a sourced benchmark.</p></article><article><span className="guide-number">4</span><h2>Harden before use</h2><p>Follow the first-step settings, update, encryption and account-safety guidance before connecting the device to important data.</p></article></div><div className="notice guide-note"><strong>About live data.</strong> Prices and availability appear from configured retailer observations or approved feeds. Benchmarks and vulnerability evidence only appear when sourced. The pilot does not invent missing facts.</div></section>
}

function AccessPanel({ access, onSignIn, onSignOut, signedIn, busy, error }) {
  const messages = {
    checking: 'Checking your BStudioB product access…',
    'signed-out': 'Sign in with the same BStudioB account you use on My Account. The catalogue opens only after BStudioB confirms an active Device Provisioning Toolkit licence.',
    denied: 'This account does not have an active Device Provisioning Toolkit licence. Check My Account; if the free licence is not listed, contact BStudioB support to have access assigned. BStudioB assigns licences separately; creating an account alone does not grant access.',
    reauthenticate: 'Your sign-in needs refreshing. Sign out, then sign in again to continue.',
    unverified: 'Verify this email address through your BStudioB account, then sign out here and sign in again. The catalogue stays locked until the account is verified and has an active DPT licence.',
    unavailable: 'Access could not be checked because the licensing service is unavailable. Catalogue data remains locked; please try again later.',
    'config-unavailable': 'The central Firebase sign-in configuration is unavailable. The BStudioB service administrator needs to complete setup.',
  }
  const accountLink = <a className="account-management-link" href="https://bstudiob.co.uk/myaccount/" target="_blank" rel="noopener noreferrer">Create or manage your BStudioB account <span aria-hidden="true">↗</span></a>
  const submitEmail = (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const email = String(values.get('email') || '').trim()
    const password = String(values.get('password') || '')
    form.reset()
    onSignIn(email, password)
  }
  return <section className="access-panel" aria-labelledby="access-heading">
    <span className="eyebrow">BStudioB account access</span>
    <h2 id="access-heading">{access === 'entitled' ? 'Access confirmed' : 'Sign in to browse devices'}</h2>
    <p role="status" aria-live="polite">{messages[access] || messages.unavailable}</p>
    {error && <p className="access-error" role="alert">{error}</p>}
    {access === 'checking' && <span className="access-progress">Checking access…</span>}
    {(access === 'signed-out' || access === 'config-unavailable') && <button className="primary" onClick={() => onSignIn()} disabled={busy || access === 'config-unavailable'}>{busy ? 'Opening Google sign-in…' : 'Continue with Google'}</button>}
    {access === 'signed-out' && <>
      <div className="access-divider" aria-hidden="true"><span>or sign in with email</span></div>
      <form className="email-signin-form" onSubmit={submitEmail}>
        <label>BStudioB account email<input name="email" type="email" autoComplete="email" required maxLength="254" /></label>
        <label>BStudioB account password<input name="password" type="password" autoComplete="current-password" required maxLength="256" /></label>
        <button className="secondary" type="submit" disabled={busy}>Sign in with email</button>
      </form>
    </>}
    {access !== 'entitled' && access !== 'checking' && accountLink}
    {signedIn && access !== 'entitled' && <button className="secondary access-signout" onClick={onSignOut}>Sign out</button>}
    <small>Sign-in state stays in memory for this tab. Password sign-in is sent directly to Firebase and is never stored by DPT. A BStudioB account must have the centrally assigned DPT licence. Creating an account does not automatically include a product licence.</small>
  </section>
}

function App() {
  const [filters, setFilters] = useState(initialFilters)
  const [priority, setPriority] = useState('security')
  const [criteria, setCriteria] = useState(fallbackCriteria)
  const [sort, setSort] = useState('security')
  const [devices, setDevices] = useState([])
  const [total, setTotal] = useState(0)
  const [catalogueStatus, setCatalogueStatus] = useState(null)
  const [selected, setSelected] = useState(null)
  const [comparisons, setComparisons] = useState([])
  const [detailTab, setDetailTab] = useState('overview')
  const [route, setRoute] = useState(routeFromHash())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [access, setAccess] = useState('checking')
  const [auth, setAuth] = useState(null)
  const [signedIn, setSignedIn] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const authEpoch = useRef(0)
  const entitledRef = useRef(false)

  const context = useMemo(() => filters.use_case === 'Work' ? { use_case: filters.use_case, work_profile: filters.work_profile } : { use_case: filters.use_case }, [filters.use_case, filters.work_profile])
  const navigate = (view, id = null) => {
    window.location.hash = view === 'detail' ? `device/${id}` : view
    setRoute({ view, id })
    window.scrollTo({ top: 0, behavior: 'auto' })
  }
  const load = async (values = filters) => {
    const requestEpoch = authEpoch.current
    setLoading(true); setError('')
    try {
      const payload = values.query ? await searchDevices(values) : await fetchDevices(values)
      if (requestEpoch !== authEpoch.current || !entitledRef.current) return
      setDevices(payload.items || []); setTotal(payload.total || 0)
      const params = new URLSearchParams(Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '' && value !== 0)))
      window.history.replaceState({}, '', `${window.location.pathname}?${params}${window.location.hash}`)
    } catch (err) { if (requestEpoch === authEpoch.current) setError(err.message) } finally { if (requestEpoch === authEpoch.current) setLoading(false) }
  }

  useEffect(() => {
    const onHashChange = () => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHashChange)
    let active = true
    let unsubscribe = null
    setAuthFailureHandler((status) => {
      authEpoch.current += 1
      entitledRef.current = false
      setAuthTokenProvider(null)
      setAccess(status === 401 ? 'reauthenticate' : status === 403 ? 'denied' : 'unavailable')
      setLoading(false)
      setCatalogueStatus(null); setDevices([]); setSelected(null); setComparisons([]); setTotal(0)
    })
    fetchFirebaseAuthConfig().then((config) => {
      if (!active) return
      const instance = initializeFirebaseAuth(config)
      setAuth(instance)
      unsubscribe = observeFirebaseUser(instance, async (user) => {
        if (!active) return
        const currentRun = ++authEpoch.current
        entitledRef.current = false
        setSignedIn(Boolean(user))
        setAuthError('')
        if (user?.email && user.emailVerified === false) {
          setAuthTokenProvider(null)
          setAccess('unverified')
          setCatalogueStatus(null)
          setDevices([]); setSelected(null); setComparisons([]); setTotal(0)
          setLoading(false)
          return
        }
        setAccess(user ? 'checking' : 'signed-out')
        setCatalogueStatus(null)
        setDevices([]); setSelected(null); setComparisons([]); setTotal(0)
        const result = await verifyEntitlementForUser(user, {
          setTokenProvider: setAuthTokenProvider,
          checkEntitlement: fetchCatalogueStatus,
          isCurrent: () => active && currentRun === authEpoch.current,
        })
        if (!active || currentRun !== authEpoch.current) return
        setAccess(result.state)
        if (result.state === 'entitled') {
          entitledRef.current = true
          setCatalogueStatus(result.payload)
          const [criteriaPayload] = await Promise.all([
            fetchCriteria().catch(() => null),
            load(initialFilters),
          ])
          if (active && currentRun === authEpoch.current && criteriaPayload) setCriteria({ ...fallbackCriteria, ...criteriaPayload })
        } else {
          setLoading(false)
        }
      }, () => {
        if (!active) return
        authEpoch.current += 1
        clearAccessOnAuthStateError({
          setTokenProvider: setAuthTokenProvider,
          setEntitled: (value) => { entitledRef.current = value },
          clearProductData: () => {
            setSignedIn(false)
            setCatalogueStatus(null); setDevices([]); setSelected(null); setComparisons([]); setTotal(0)
          },
        })
        setAuthError('Google sign-in could not be initialized. Refresh the page or contact BStudioB support.')
        setAccess('unavailable')
        setLoading(false)
      })
    }).catch((configError) => {
      if (!active) return
      setAuthError(configError?.status === 503
        ? 'Firebase sign-in setup is not available from the central service yet.'
        : 'Could not load the sign-in configuration. Please try again later.')
      setAccess('config-unavailable')
      setLoading(false)
    })
    return () => { active = false; authEpoch.current += 1; entitledRef.current = false; setAuthFailureHandler(null); unsubscribe?.(); window.removeEventListener('hashchange', onHashChange) }
  }, [])
  useEffect(() => {
    if (access === 'entitled' && route.view === 'detail' && route.id && (!selected || selected.id !== route.id)) select(route.id)
  }, [access, route.view, route.id, selected?.id])
  const update = (event) => setFilters({ ...filters, [event.target.name]: event.target.value })
  const securityCoverage = devices.filter((device) => device.security?.score != null).length
  const performanceCoverage = devices.filter((device) => device.benchmark?.overall_index != null).length
  const sortedDevices = [...devices].sort((a, b) => { const price = (device) => currentOffer(device)?.total_price ?? currentOffer(device)?.price ?? Number.POSITIVE_INFINITY; return sort === 'price' ? price(a) - price(b) : sort === 'performance' ? descendingRated(a.benchmark?.overall_index, b.benchmark?.overall_index) : descendingRated(a.security?.score, b.security?.score) })
  const select = async (id) => { const requestEpoch = authEpoch.current; setError(''); try { const payload = await fetchDevice(id, context); if (requestEpoch !== authEpoch.current || !entitledRef.current) return; setSelected(payload.item); setComparisons([]); setDetailTab('overview'); navigate('detail', id) } catch (err) { if (requestEpoch === authEpoch.current) setError(err.message) } }
  const compare = async () => { if (!selected) return; const requestEpoch = authEpoch.current; try { const payload = await fetchComparisons(selected.id, { category: 'same', price_range: 'similar', performance: 'similar', ...context }); if (requestEpoch === authEpoch.current && entitledRef.current) setComparisons(payload.items || []) } catch (err) { if (requestEpoch === authEpoch.current) setError(err.message) } }
  const chooseUseCase = (useCase) => setFilters({ ...filters, use_case: useCase })
  const clearFilters = () => { const next = { ...initialFilters, use_case: filters.use_case, work_profile: filters.work_profile }; setFilters(next); setPriority('security'); setSort('security'); load(next) }
  const refreshCatalogue = async () => {
    const requestEpoch = authEpoch.current
    setError(''); setLoading(true)
    try {
      const [status] = await Promise.all([fetchCatalogueStatus(), load(filters)])
      if (requestEpoch === authEpoch.current && entitledRef.current) setCatalogueStatus(status)
    } catch (err) {
      if (requestEpoch === authEpoch.current) setError(err.message)
    } finally {
      if (requestEpoch === authEpoch.current) setLoading(false)
    }
  }
  const beginGoogleSignIn = async (email, password) => {
    if (!auth) return
    setAuthBusy(true); setAuthError('')
    try {
      if (email !== undefined) await signInWithEmail(auth, email, password)
      else await signInWithGoogle(auth)
    } catch (signInError) {
      const code = signInError?.code
      setAuthError(code === 'auth/popup-blocked' ? 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.'
        : code === 'auth/popup-closed-by-user' ? 'The sign-in window was closed before sign-in finished.'
          : email !== undefined ? 'Email sign-in could not be completed. Check your details or use My Account for account help.'
            : 'Google sign-in could not be completed. The central Google sign-in setup may need attention.')
    } finally { setAuthBusy(false) }
  }
  const endGoogleSignIn = async () => {
    if (auth) await signOutFirebaseUser(auth).catch(() => {})
    authEpoch.current += 1; entitledRef.current = false
    setAuthTokenProvider(null); setSignedIn(false); setAccess('signed-out')
    setLoading(false); setDevices([]); setSelected(null); setComparisons([]); setCatalogueStatus(null); setTotal(0)
  }
  const emptyState = ['Work', 'Government'].includes(filters.use_case)
    ? <><strong>{filters.use_case === 'Government' ? 'No public-sector shortlist is ready yet.' : 'No business shortlist is ready yet.'}</strong><p>The live catalogue does not yet contain enough confirmed OS, support or security evidence for this context. Relaxing filters may show products, but it will not create missing evidence.</p></>
    : <><strong>No devices matched these choices.</strong><p>Try increasing the budget or removing one filter.</p></>

  return <div className="app-shell">
    <header className="app-bar"><a className="brand" href="#browse" onClick={() => navigate('browse')}><img className="brand-mark" src="/dpt-mark.svg" alt="" /><span><strong>Device Provisioning</strong><small>Toolkit by BStudioB</small></span></a><nav className="primary-nav" aria-label="Primary navigation"><button className={route.view === 'browse' ? 'active' : ''} onClick={() => navigate('browse')}>Browse devices</button><button className={route.view === 'guide' ? 'active' : ''} onClick={() => navigate('guide')}>How scoring works</button><button className={route.view === 'about' ? 'active' : ''} onClick={() => navigate('about')}>Why DPT</button></nav><button className="account-button" onClick={() => signedIn ? endGoogleSignIn() : beginGoogleSignIn()} disabled={!auth || authBusy}>{signedIn ? 'Sign out' : 'Sign in'}</button><span className="pilot-badge"><span className="pilot-full">Invite-only pilot</span><span className="pilot-short">Pilot</span></span></header>
    <main className="page-shell">
      {access !== 'entitled' && <AccessPanel access={access} onSignIn={beginGoogleSignIn} onSignOut={endGoogleSignIn} signedIn={signedIn} busy={authBusy} error={authError} />}
      {route.view === 'about' && <About />}
      {route.view === 'guide' && <Guide />}
      {route.view === 'detail' && selected && <DeviceDetail device={selected} comparisons={comparisons} context={context} detailTab={detailTab} onTabChange={setDetailTab} onCompare={compare} onBack={() => navigate('browse')} />}
      {route.view === 'detail' && !selected && <div className="notice">Loading this device review…</div>}
      {route.view === 'browse' && <>
        <section className="browse-intro"><div><span className="eyebrow">Safer device decisions</span><h1>Find a device that fits.</h1><p>Compare devices for home, business or public-sector use. See the security trade-offs and practical steps in plain English.</p><div className="intro-actions"><a className="secondary" href="#about">Why this tool was created <span>→</span></a><span className="intro-note">Built from evidence-led provisioning research.</span></div></div><div className="status-panel"><strong>{access === 'entitled' ? catalogueStateLabel(catalogueStatus) : 'Invite-only access'}</strong><span>{access === 'entitled' ? `${catalogueStatus?.product_count ?? '—'} products · ${catalogueStatus?.current_offer_count ?? 0} observed offers` : 'Sign in to check your access and browse the catalogue.'}</span>{access === 'entitled' && <><small>Prices and evidence are labelled by freshness.</small><button className="quiet refresh-button" onClick={refreshCatalogue} disabled={loading}>↻ {loading ? 'Refreshing…' : 'Refresh catalogue'}</button></>}</div></section>
        {access === 'entitled' && <>
        <DataQualityPanel status={catalogueStatus} />
        <section className="context-strip" aria-label="Choose your situation"><span className="context-label">I’m choosing for</span><div className="context-options"><button className={filters.use_case === 'Personal' ? 'selected' : ''} onClick={() => chooseUseCase('Personal')}>Home & personal</button><button className={filters.use_case === 'Work' ? 'selected' : ''} onClick={() => chooseUseCase('Work')}>Small business</button><button className={filters.use_case === 'Government' ? 'selected' : ''} onClick={() => chooseUseCase('Government')}>Public sector</button></div><button className="guide-link" onClick={() => navigate('guide')}>How it works →</button></section>
        <section className="search-panel"><div className="panel-heading"><div><span className="eyebrow">Find a shortlist</span><h2>Tell us what you need</h2></div><span className="step-label">1 of 2</span></div><form onSubmit={(event) => { event.preventDefault(); load() }}>
          <div className="quick-fields"><label>What matters most?<select value={priority} onChange={(event) => { setPriority(event.target.value); setSort(event.target.value) }}><option value="security">Security baseline</option><option value="performance">Performance</option><option value="price">Lower price</option></select></label>
          {filters.use_case === 'Work' && <label>Work role<select name="work_profile" value={filters.work_profile} onChange={update}>{criteria.work_profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.label}</option>)}</select></label>}
          <label>Search by name or brand<input name="query" value={filters.query} onChange={update} placeholder="MacBook, ThinkPad, Surface…" maxLength="100" /></label></div>
          <button className="primary" type="submit">{loading ? 'Loading…' : 'Show recommendations'} <span>→</span></button>
          <details className="advanced-filters" open><summary>More filters <span>Adjust device type, brand, OS and minimum specifications</span></summary><div className="advanced-grid"><label>Device type<select name="category" value={filters.category} onChange={update}><option value="">Any type</option>{criteria.categories.map(category => <option key={category}>{category}</option>)}</select></label>
          <label>Brand<select name="brand" value={filters.brand} onChange={update}><option value="">Any brand</option>{criteria.brands.map(brand => <option key={brand}>{brand}</option>)}</select></label>
          <label>Operating system<select name="operating_system" value={filters.operating_system} onChange={update}><option value="">Any OS</option>{criteria.operating_systems.map(os => <option key={os}>{os}</option>)}</select></label>
          <label>Maximum price (£)<input name="price_max" type="number" min="0" max="100000" value={filters.price_max} onChange={update} /></label><label>Minimum RAM (GB)<input name="ram" type="number" min="0" max="128" value={filters.ram} onChange={update} /></label><label>Minimum storage (GB)<input name="storage" type="number" min="0" max="100000" value={filters.storage} onChange={update} /></label></div></details>
        </form></section>
        {error && <div className="notice error" role="alert">{error}</div>}
        <section className="results" aria-labelledby="results-heading"><div className="section-heading"><div><span className="eyebrow">Your shortlist</span><h2 id="results-heading">{filters.query ? 'Search results' : 'Current catalogue'}</h2><p className="muted" role="status" aria-live="polite" aria-atomic="true">For {filters.use_case === 'Work' ? 'business' : filters.use_case.toLowerCase()} use · {total} devices found</p></div><div className="result-controls"><span className="catalogue-chip"><i /> {catalogueStateLabel(catalogueStatus)}</span><label>Sort<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="security">Security first{securityCoverage ? '' : ' (when rated)'}</option><option value="performance">Performance first{performanceCoverage ? '' : ' (when benchmarked)'}</option><option value="price">Lowest observed price</option></select></label></div></div>
          {!loading && devices.length > 0 && !securityCoverage && sort === 'security' && <p className="sort-note" role="note">No devices in this shortlist have a responsible security rating yet, so the order is unchanged.</p>}
          {!loading && devices.length > 0 && !performanceCoverage && sort === 'performance' && <p className="sort-note" role="note">No sourced performance benchmarks are attached yet, so the order is unchanged.</p>}
          {catalogueStatus && ['empty', 'unavailable', 'stale'].includes(catalogueStatus.catalogue_state) && <div className="notice warning"><strong>{catalogueStateLabel(catalogueStatus)}.</strong> This interface will not invent prices, benchmark results or product photographs. An approved feed must be loaded before the service can make live recommendations.</div>}
          {catalogueStatus?.catalogue_mode === 'retailer_observation' && catalogueStatus.catalogue_state === 'current' && <div className="notice"><strong>Live retailer observations.</strong> Prices, stock and product details can change; confirm them on the linked retailer page before buying.</div>}
          {loading ? <div className="notice" role="status" aria-live="polite">Loading the current catalogue…</div> : sortedDevices.length ? <div className="device-grid">{sortedDevices.map(device => <DeviceCard key={device.id} device={device} onSelect={select} />)}</div> : <div className="notice empty-state">{emptyState}<div className="empty-actions"><button className="secondary" onClick={clearFilters}>Clear filters and browse</button></div></div>}
        </section>
        </>}
      </>}
    </main>
    <footer><p>The catalogue is guidance, not certification. Prices and availability must be checked before purchase.</p><p>This is an invite-only pilot. BStudioB account sign-in confirms product access; an active central licence is required.</p></footer>
  </div>
}

createRoot(document.getElementById('root')).render(<App />)
