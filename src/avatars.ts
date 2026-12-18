// Bot photos, for the tab only (a components panel's Image takes only files inside the plugin).
// Orca keeps each bot in a folder under its data folder: `bot.json` says `avatar: "upload:<id>"`
// when the person uploaded a photo, saved next to it as `avatar.png`; `mascot:<code>` avatars are
// drawn by Orca and have no file, so those bots keep the generic icon.
// The worker only reads these files; nothing about the person is hard-coded.
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Bigger files are skipped: the tab only draws them at 20 px. */
export const MAX_AVATAR_BYTES = 2 << 20

export type AvatarFile = { path: string; key: string }

/** Where Orca may keep its bots: its own data folder (`ORCA_USER_DATA_PATH`, set for plugin
 * workers) and `~/.orca`, which Orca uses instead when its data folder is a standard one. */
export function botsDirs(env: Record<string, string | undefined> = process.env, home = homedir()): string[] {
  const dirs = [env.ORCA_USER_DATA_PATH ? join(env.ORCA_USER_DATA_PATH, 'bots') : null, join(home, '.orca', 'bots')]
  return [...new Set(dirs.filter((d): d is string => d !== null))]
}

type BotJson = { id?: unknown; avatar?: unknown; avatarRevision?: unknown }

/** Bot id → its uploaded photo. `key` changes when the photo does, so the tab knows when to ask
 * again; it carries no image data, so it is cheap to send with every snapshot. */
export async function findAvatars(dirs: string[]): Promise<Map<string, AvatarFile>> {
  const found = new Map<string, AvatarFile>()
  for (const dir of dirs) {
    const names = await readdir(dir).catch(() => [] as string[])
    for (const name of names) {
      try {
        const meta = JSON.parse(await readFile(join(dir, name, 'bot.json'), 'utf8')) as BotJson
        if (typeof meta.id !== 'string' || found.has(meta.id)) continue
        if (typeof meta.avatar !== 'string' || !meta.avatar.startsWith('upload:')) continue
        const path = join(dir, name, 'avatar.png')
        const info = await stat(path)
        if (!info.isFile() || info.size > MAX_AVATAR_BYTES) continue
        found.set(meta.id, { path, key: `${meta.avatar}:${String(meta.avatarRevision ?? 0)}:${info.size}:${Math.round(info.mtimeMs)}` })
      } catch {
        // No bot.json, not JSON, or no photo: this bot keeps the icon.
      }
    }
  }
  return found
}

/** The photo as a data URL, only if it really is a PNG. */
export async function readAvatar(file: AvatarFile): Promise<string | null> {
  const bytes = await readFile(file.path)
  // The size was checked when the photo was found, but the file may have grown since.
  if (bytes.length > MAX_AVATAR_BYTES) return null
  const png = bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  return png ? `data:image/png;base64,${bytes.toString('base64')}` : null
}
