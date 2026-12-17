/** Public Authenticode identity shared by the verifier, cache and preflight. */
import type { X509Certificate } from 'node:crypto'
import type { WindowsRuntimeSignature, WindowsSigningIdentity } from './windows-runtime-signature.mjs'

/** Shared PowerShell signature fields for individual and batched checks. */
export const WINDOWS_SIGNATURE_FIELDS: string

/**
 * Require code signing authorization on a leaf certificate.
 * @param certificate Public leaf.
 * @returns Whether the certificate can identify a release signer.
 */
export function isCodeSigningCertificate(certificate: X509Certificate): boolean

/**
 * Encode the publisher attributes understood by electron-updater.
 * @param certificate Public code signing leaf.
 * @returns Distinguished name, absent when required attributes are missing or ambiguous.
 */
export function windowsCertificatePublisher(certificate: X509Certificate): string | undefined

/**
 * Validate a single public Authenticode result.
 * @param value Parsed PowerShell observation.
 * @param path File for diagnostics.
 * @returns Trust, timestamp and signer identity.
 */
export function parseWindowsSignature(value: unknown, path: string): WindowsRuntimeSignature

/**
 * Require a valid timestamped signature from the selected signer.
 * @param signature Public inspection result.
 * @param identity Expected leaf or Azure publisher and usages.
 * @returns Whether the signature matches the release.
 */
export function matchesWindowsSignature(signature: WindowsRuntimeSignature, identity: WindowsSigningIdentity): boolean
