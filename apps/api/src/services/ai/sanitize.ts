import { roleForCategory, type OutfitRole } from '@modanet/shared';
import type { GeneratedOutfit, OutfitGenerationRequest } from './types';

/** No nos fiamos de la salida de ningún modelo: sólo ids del armario, sin repetir, con un rol coherente. */
export function sanitizeOutfits(raw: unknown, req: OutfitGenerationRequest): GeneratedOutfit[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map(req.wardrobe.map((g) => [g.id, g]));
  const result: GeneratedOutfit[] = [];

  for (const o of raw.slice(0, req.count)) {
    if (!o || typeof o !== 'object') continue;
    const r = o as Record<string, unknown>;
    const seen = new Set<string>();
    const items: { garmentId: string; role: OutfitRole }[] = [];
    for (const it of Array.isArray(r.items) ? r.items : []) {
      const id = (it as { garment_id?: unknown })?.garment_id;
      if (typeof id !== 'string' || seen.has(id)) continue;
      const garment = byId.get(id);
      if (!garment) continue;
      seen.add(id);
      // El rol se deduce de la categoría real de la prenda, no de lo que diga el modelo.
      items.push({ garmentId: id, role: roleForCategory(garment.category) });
    }
    for (const anchor of req.anchorIds) {
      if (!seen.has(anchor) && byId.has(anchor)) {
        items.push({ garmentId: anchor, role: roleForCategory(byId.get(anchor)!.category) });
        seen.add(anchor);
      }
    }
    if (items.length < 2) continue;
    result.push({
      title: typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 80) : `Outfit ${result.length + 1}`,
      description: typeof r.description === 'string' ? r.description.trim().slice(0, 1000) : '',
      tips: typeof r.tips === 'string' && r.tips.trim() ? r.tips.trim().slice(0, 400) : null,
      items,
    });
  }
  return result;
}
