/** Compare trusted Authenticode leaves by certificate for SafeNet and by publisher and EKUs for Azure. */
import { X509Certificate } from 'node:crypto'

/** Common fields for single-file and batched PowerShell Authenticode inspections. */
export const WINDOWS_SIGNATURE_FIELDS = 'status=[string]$s.Status;timestamped=($null -ne $s.TimeStamperCertificate);thumbprint=$s.SignerCertificate.Thumbprint;certificate=$(if($s.SignerCertificate){[Convert]::ToBase64String($s.SignerCertificate.RawData)})'

const CODE_SIGNING_EKU = '1.3.6.1.5.5.7.3.3'

/**
 * Require a non-CA leaf authorized for code signing.
 * @param {X509Certificate} certificate Public leaf from a file or Authenticode.
 * @returns {boolean} Whether this certificate can identify the release signer.
 */
export function isCodeSigningCertificate(certificate) {
  return !certificate.ca && certificate.keyUsage?.includes(CODE_SIGNING_EKU) === true
}

/**
 * Encode the single-valued attributes shared by OpenSSL and the Windows updater's DN parser.
 * @param {X509Certificate} certificate Public code-signing leaf.
 * @returns {string | undefined} Updater publisher, absent for other vendors with missing or ambiguous attributes.
 */
export function windowsCertificatePublisher(certificate) {
  const subject = certificate.toLegacyObject().subject
  const fields = []
  for (const key of ['CN', 'O', 'C']) {
    const value = subject?.[key]
    if (typeof value !== 'string' || !value.trim()) return undefined
    const escaped = value.replace(/[\\",;+\x00-\x20]/gu,
      character => `\\${character.charCodeAt(0).toString(16).padStart(2, '0')}`)
    fields.push(`${key}=${escaped}`)
  }
  return fields.join(',')
}

/**
 * Validate a PowerShell signature row and retain only public identity attributes in the audit log.
 * @param {object} value Parsed Authenticode observation.
 * @param {string} path Inspected file for diagnostics.
 * @returns {import('./windows-runtime-signature.mjs').WindowsRuntimeSignature} Trust, timestamp and signer.
 */
export function parseWindowsSignature(value, path) {
  if (!value || typeof value !== 'object' || typeof value.status !== 'string' || typeof value.timestamped !== 'boolean'
    || !(value.thumbprint === null || typeof value.thumbprint === 'string' && /^[A-F\d]{40}$/iu.test(value.thumbprint))) {
    throw new Error(`Windows code: invalid signature inspection: ${path}`)
  }
  const result = { status: value.status, timestamped: value.timestamped, thumbprint: value.thumbprint }
  if (value.status === 'Valid' && value.certificate != null) {
    if (typeof value.certificate !== 'string') throw new Error(`Windows code: invalid signer certificate: ${path}`)
    const leaf = new X509Certificate(Buffer.from(value.certificate, 'base64'))
    if (leaf.fingerprint.replaceAll(':', '') !== value.thumbprint?.toUpperCase()) {
      throw new Error(`Windows code: inconsistent signer certificate: ${path}`)
    }
    const publisher = isCodeSigningCertificate(leaf) && windowsCertificatePublisher(leaf)
    // Azure issues short-lived leaves with a stable certificate-profile EKU.
    if (publisher) result.signer = { publisher, usages: leaf.keyUsage.sort().join(',') }
  }
  return result
}

/**
 * Require trusted, timestamped code and the identity selected by the supervised signing stage.
 * @param {import('./windows-runtime-signature.mjs').WindowsRuntimeSignature} signature Public inspection.
 * @param {import('./windows-runtime-signature.mjs').WindowsSigningIdentity} identity Expected release signer.
 * @returns {boolean} Whether the file can be published or restored.
 */
export function matchesWindowsSignature(signature, identity) {
  if (signature.status !== 'Valid' || !signature.timestamped || !signature.thumbprint) return false
  return 'thumbprint' in identity
    ? signature.thumbprint.toUpperCase() === identity.thumbprint.toUpperCase()
    : signature.signer?.publisher === identity.signer.publisher && signature.signer.usages === identity.signer.usages
}
