import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "..", "..", "data");
const THREAT_STORE_PATH = join(DATA_DIR, "threat-photos.json");
const GENERATED_WIDTH = 900;
const GENERATED_HEIGHT = 1200;

export interface ThreatSourcePhoto {
  url?: string;
  name: string;
  ingestedAt: string;
}

export interface ThreatPhotoVersion {
  version: number;
  fatnessMultiplier: number;
  url: string;
  name: string;
  createdAt: string;
  source: "webhook" | "subagent" | "enhance";
}

export interface ThreatPhotoSequence {
  threatId: string;
  sourcePhoto: ThreatSourcePhoto;
  versions: ThreatPhotoVersion[];
  currentVersion: number;
  buttonClickCount: number;
  updatedAt: string;
}

export interface ThreatPhotoStore {
  threats: Record<string, ThreatPhotoSequence>;
}

export interface IngestThreatPhotoInput {
  threatId: string;
  sourcePhotoUrl?: string;
  sourcePhotoName: string;
}

export interface ThreatPhotoStatus {
  threatId: string;
  sourcePhotoName: string;
  currentVersion: number;
  nextVersion: number;
  buttonClickCount: number;
  fatnessMultiplier: number;
  currentPhotoUrl: string;
  currentPhotoName: string;
  versionCount: number;
  versions: ThreatPhotoVersion[];
  updatedAt: string;
}

export interface GenerateFatterPhotoInput {
  threatId: string;
  sourcePhoto: ThreatSourcePhoto;
  previousVersion: ThreatPhotoVersion;
  nextVersion: number;
}

export interface GeneratedFatterPhoto {
  url: string;
  name: string;
}

export interface GenerateEnhancedPhotoInput {
  threatId: string;
  currentVersion: ThreatPhotoVersion;
  nextVersion: number;
}

function defaultThreatPhotoStore(): ThreatPhotoStore {
  return { threats: {} };
}

function normalizeThreatId(threatId: string): string {
  const normalized = threatId.trim();
  if (!normalized) {
    throw new Error("Threat id is required");
  }
  return normalized;
}

function normalizePhotoName(name: string): string {
  const normalized = name.trim();
  if (!normalized) {
    throw new Error("Source photo name is required");
  }
  return normalized;
}

function normalizeOptionalPhotoUrl(url: string | undefined): string | undefined {
  const normalized = url?.trim();
  return normalized ? normalized : undefined;
}

function loadThreatPhotoStore(): ThreatPhotoStore {
  if (!existsSync(THREAT_STORE_PATH)) {
    return defaultThreatPhotoStore();
  }
  try {
    const raw = readFileSync(THREAT_STORE_PATH, "utf8");
    return { ...defaultThreatPhotoStore(), ...JSON.parse(raw) };
  } catch {
    return defaultThreatPhotoStore();
  }
}

function saveThreatPhotoStore(store: ThreatPhotoStore): void {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
  writeFileSync(THREAT_STORE_PATH, JSON.stringify(store, null, 2));
}

function appendDeterministicVersionQuery(
  sourceUrl: string,
  threatId: string,
  version: number,
): string {
  const separator = sourceUrl.includes("?") ? "&" : "?";
  const fatnessMultiplier = Number((1 + version * 0.1).toFixed(2));
  return `${sourceUrl}${separator}threat=${encodeURIComponent(threatId)}&version=${version}&fatness=${fatnessMultiplier}`;
}

function appendEnhancementQuery(
  sourceUrl: string,
  threatId: string,
  version: number,
): string {
  const separator = sourceUrl.includes("?") ? "&" : "?";
  return `${sourceUrl}${separator}threat=${encodeURIComponent(threatId)}&version=${version}&enhance=portrait-polish`;
}

function deterministicGeneratedPhotoUrl(
  threatId: string,
  sourcePhotoName: string,
  version: number,
): string {
  const seed = encodeURIComponent(`${threatId}-${sourcePhotoName}-fatter-${version}`);
  return `https://picsum.photos/seed/${seed}/${GENERATED_WIDTH}/${GENERATED_HEIGHT}?version=${version}`;
}

function createSourceVersion(input: IngestThreatPhotoInput, ingestedAt: string): ThreatPhotoVersion {
  const name = normalizePhotoName(input.sourcePhotoName);
  const sourcePhotoUrl = normalizeOptionalPhotoUrl(input.sourcePhotoUrl);
  return {
    version: 0,
    fatnessMultiplier: 1,
    url:
      sourcePhotoUrl ??
      deterministicGeneratedPhotoUrl(normalizeThreatId(input.threatId), name, 0),
    name,
    createdAt: ingestedAt,
    source: "webhook",
  };
}

function toThreatPhotoStatus(sequence: ThreatPhotoSequence): ThreatPhotoStatus {
  const current = sequence.versions[sequence.currentVersion];
  if (!current) {
    throw new Error(`Threat ${sequence.threatId} has no current photo version`);
  }

  return {
    threatId: sequence.threatId,
    sourcePhotoName: sequence.sourcePhoto.name,
    currentVersion: sequence.currentVersion,
    nextVersion: sequence.currentVersion + 1,
    buttonClickCount: sequence.buttonClickCount,
    fatnessMultiplier: current.fatnessMultiplier,
    currentPhotoUrl: current.url,
    currentPhotoName: current.name,
    versionCount: sequence.versions.length,
    versions: [...sequence.versions],
    updatedAt: sequence.updatedAt,
  };
}

function getThreatOrThrow(store: ThreatPhotoStore, threatId: string): ThreatPhotoSequence {
  const normalizedThreatId = normalizeThreatId(threatId);
  const sequence = store.threats[normalizedThreatId];
  if (!sequence) {
    throw new Error(`Threat ${normalizedThreatId} has no ingested photo`);
  }
  return sequence;
}

function createDefaultThreatSequence(threatId: string): ThreatPhotoSequence {
  const normalizedThreatId = normalizeThreatId(threatId);
  const now = new Date().toISOString();
  const sourcePhotoName = "Private gallery preview";
  const url = `https://picsum.photos/seed/${encodeURIComponent(`${normalizedThreatId}-wedding`)}/900/1125`;

  return {
    threatId: normalizedThreatId,
    sourcePhoto: {
      url,
      name: sourcePhotoName,
      ingestedAt: now,
    },
    versions: [
      {
        version: 0,
        fatnessMultiplier: 1,
        url,
        name: sourcePhotoName,
        createdAt: now,
        source: "webhook",
      },
    ],
    currentVersion: 0,
    buttonClickCount: 0,
    updatedAt: now,
  };
}

function getOrCreateThreat(store: ThreatPhotoStore, threatId: string): ThreatPhotoSequence {
  const normalizedThreatId = normalizeThreatId(threatId);
  const existing = store.threats[normalizedThreatId];
  if (existing) return existing;

  const sequence = createDefaultThreatSequence(normalizedThreatId);
  store.threats[normalizedThreatId] = sequence;
  return sequence;
}

export async function stubFatterPhotoSubagent(
  input: GenerateFatterPhotoInput,
): Promise<GeneratedFatterPhoto> {
  const sourceUrl = input.sourcePhoto.url;
  const url = sourceUrl
    ? appendDeterministicVersionQuery(sourceUrl, input.threatId, input.nextVersion)
    : deterministicGeneratedPhotoUrl(
        input.threatId,
        input.sourcePhoto.name,
        input.nextVersion,
      );

  return {
    url,
    name: `${input.sourcePhoto.name} +${input.nextVersion * 10}%`,
  };
}

export async function stubEnhancedPhotoSubagent(
  input: GenerateEnhancedPhotoInput,
): Promise<GeneratedFatterPhoto> {
  return {
    url: appendEnhancementQuery(input.currentVersion.url, input.threatId, input.nextVersion),
    name: `${input.currentVersion.name} enhanced`,
  };
}

export function ingestThreatPhotoFromWebhook(input: IngestThreatPhotoInput): ThreatPhotoStatus {
  const threatId = normalizeThreatId(input.threatId);
  const sourcePhotoName = normalizePhotoName(input.sourcePhotoName);
  const sourcePhotoUrl = normalizeOptionalPhotoUrl(input.sourcePhotoUrl);
  const now = new Date().toISOString();
  const store = loadThreatPhotoStore();
  const sourcePhoto: ThreatSourcePhoto = {
    url: sourcePhotoUrl,
    name: sourcePhotoName,
    ingestedAt: now,
  };
  const sourceVersion = createSourceVersion(
    { threatId, sourcePhotoName, sourcePhotoUrl },
    now,
  );

  store.threats[threatId] = {
    threatId,
    sourcePhoto,
    versions: [sourceVersion],
    currentVersion: 0,
    buttonClickCount: 0,
    updatedAt: now,
  };

  saveThreatPhotoStore(store);
  return toThreatPhotoStatus(store.threats[threatId]);
}

export async function createNextThreatPhotoVersion(
  threatId: string,
): Promise<ThreatPhotoStatus> {
  const store = loadThreatPhotoStore();
  const sequence = getOrCreateThreat(store, threatId);
  const nextVersion = sequence.versions.length;
  const previousVersion = sequence.versions[nextVersion - 1];
  if (!previousVersion) {
    throw new Error(`Threat ${sequence.threatId} has no previous photo version`);
  }

  const generated = await stubFatterPhotoSubagent({
    threatId: sequence.threatId,
    sourcePhoto: sequence.sourcePhoto,
    previousVersion,
    nextVersion,
  });
  const now = new Date().toISOString();

  sequence.versions.push({
    version: nextVersion,
    fatnessMultiplier: Number((1 + nextVersion * 0.1).toFixed(2)),
    url: generated.url,
    name: generated.name,
    createdAt: now,
    source: "subagent",
  });
  sequence.currentVersion = nextVersion;
  sequence.updatedAt = now;

  saveThreatPhotoStore(store);
  return toThreatPhotoStatus(sequence);
}

export async function advanceThreatPhotoAfterButtonClick(
  threatId: string,
): Promise<ThreatPhotoStatus> {
  const store = loadThreatPhotoStore();
  const sequence = getOrCreateThreat(store, threatId);
  const nextVersion = sequence.currentVersion + 1;

  if (!sequence.versions[nextVersion]) {
    const previousVersion = sequence.versions[sequence.currentVersion];
    if (!previousVersion) {
      throw new Error(`Threat ${sequence.threatId} has no current photo version`);
    }

    const generated = await stubFatterPhotoSubagent({
      threatId: sequence.threatId,
      sourcePhoto: sequence.sourcePhoto,
      previousVersion,
      nextVersion,
    });

    sequence.versions.push({
      version: nextVersion,
      fatnessMultiplier: Number((1 + nextVersion * 0.1).toFixed(2)),
      url: generated.url,
      name: generated.name,
      createdAt: new Date().toISOString(),
      source: "subagent",
    });
  }

  sequence.currentVersion = nextVersion;
  sequence.buttonClickCount += 1;
  sequence.updatedAt = new Date().toISOString();

  saveThreatPhotoStore(store);
  return toThreatPhotoStatus(sequence);
}

export async function enhanceCurrentThreatPhoto(
  threatId: string,
): Promise<ThreatPhotoStatus> {
  const store = loadThreatPhotoStore();
  const sequence = getOrCreateThreat(store, threatId);
  const currentVersion = sequence.versions[sequence.currentVersion];
  if (!currentVersion) {
    throw new Error(`Threat ${sequence.threatId} has no current photo version`);
  }

  const nextVersion = sequence.versions.length;
  const enhanced = await stubEnhancedPhotoSubagent({
    threatId: sequence.threatId,
    currentVersion,
    nextVersion,
  });
  const now = new Date().toISOString();

  sequence.versions.push({
    version: nextVersion,
    fatnessMultiplier: currentVersion.fatnessMultiplier,
    url: enhanced.url,
    name: enhanced.name,
    createdAt: now,
    source: "enhance",
  });
  sequence.currentVersion = nextVersion;
  sequence.updatedAt = now;

  saveThreatPhotoStore(store);
  return toThreatPhotoStatus(sequence);
}

export function getThreatPhotoStatus(threatId: string): ThreatPhotoStatus {
  const store = loadThreatPhotoStore();
  return toThreatPhotoStatus(getThreatOrThrow(store, threatId));
}

export function listThreatPhotoStatuses(): ThreatPhotoStatus[] {
  const store = loadThreatPhotoStore();
  return Object.values(store.threats).map(toThreatPhotoStatus);
}
