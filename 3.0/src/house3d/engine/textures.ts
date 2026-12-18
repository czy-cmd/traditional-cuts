// Inlined texture lookup. `virtual:textures` is generated at build time by
// src/build-house3d.mjs: it maps each texture base name (e.g. "bluestone_albedo")
// to a WebP data URL, so the final bundle never touches the network.
import TEXTURES from 'virtual:textures';

const MAP = TEXTURES as unknown as Record<string, string>;

/** 全部内联纹理（name -> data:image/webp;base64,...），供 TextureBank / Worker 解码使用 */
export const TEXTURE_DATA: Record<string, string> = MAP;

export function textureUrl(file: string): string {
  const key = file.replace(/\.(png|webp)$/i, '');
  const url = MAP[key];
  if (!url) {
    throw new Error('[PaperBloomHouse3D] missing inlined texture: ' + file);
  }
  return url;
}

export function textureCount(): number {
  return Object.keys(MAP).length;
}
