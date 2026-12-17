/** File-owned Windows signing providers and their supervised release hooks. */
import type { createWindowsTokenSigner } from './windows-sign.mjs'
import type { WindowsPublisherIdentity, WindowsSigningIdentity } from './windows-runtime-signature.mjs'

type SigningHook = ReturnType<typeof createWindowsTokenSigner>

/** Configuration fields accepted only from the signing file or local target dotenv. */
export const WINDOWS_SIGNING_FIELDS: readonly string[]

/** Validated SDK tools and Copera's CLI-only Azure metadata. */
export interface AzureSigningProvider {
  provider: 'azure'
  signTool: string
  dlib: string
  metadata: string
}

/** Prepared local tools. Azure release signing additionally requires a verified probe. */
export type WindowsSigningProvider = AzureSigningProvider | {
  provider: 'safenet'
  signTool: string
  certificateFile: string
  sign: SigningHook
}

/** Public signing policy and hook shared by runtime and artifact stages. */
export interface WindowsReleaseSigning {
  sign: SigningHook
  identity: WindowsSigningIdentity
  publisherName: string
  cacheInputs: string[]
}

/**
 * Validate local inputs without authenticating or signing.
 * @param environment File-owned Windows settings.
 * @param options Supervised run and isolated interlock for SafeNet.
 * @returns Provider with validated tools.
 */
export function resolveWindowsSigningProvider(environment: NodeJS.ProcessEnv, options?: {
  runDirectory: string
  stateDirectory?: string | undefined
}): WindowsSigningProvider

/**
 * Sign the private Azure probe or require the verified publisher for release targets.
 * @param provider Local tools and public profile metadata.
 * @param options Supervised run, signing mode and optional runtime copy verifier.
 * @returns Serialized Azure signing hook.
 */
export function createWindowsAzureSigner(provider: AzureSigningProvider, options: { runDirectory: string } & (
  { probe: true } | { signer: WindowsPublisherIdentity; preserveSignature?: (path: string) => Promise<boolean> }
)): SigningHook

/**
 * Bind all release hooks to the verified preflight publisher or configured SafeNet certificate.
 * @param environment Supervised signing environment.
 * @param preserveSignature Optional byte and trust check for copied runtime files.
 * @returns Signing hook, required identity, updater publisher and public cache inputs.
 */
export function createWindowsReleaseSigning(
  environment: NodeJS.ProcessEnv, preserveSignature?: (path: string) => Promise<boolean>,
): WindowsReleaseSigning
