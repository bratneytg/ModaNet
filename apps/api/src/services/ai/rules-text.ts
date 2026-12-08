import type { Lang, Season } from '@modanet/shared';

/** Textos del generador por reglas en cada idioma. */
export interface RuleText {
  notEnough: string;
  noShoes: string;
  noCoat: string;
  aiFailed: string;
  riskNeedsAi: string;
  toneDown(from: string, to: string): string;
  toneRemoved(from: string): string;
  look: string;
  titleWithColors(occasion: string, colors: string): string;
  and: string;
  season: Record<Season, string>;
  forSeason(season: string): string;
  baseColors(colors: string): string;
  coloredGarment(color: string): string;
  newGarment: string;
}

export const RULE_TEXT: Record<Lang, RuleText> = {
  es: {
    notEnough:
      'Para crear outfits necesitas al menos una parte de arriba y una de abajo (o un vestido/mono) con su categoría asignada.',
    noShoes: 'Añade calzado a tu armario para tener outfits completos.',
    noCoat: 'Para este clima vendría bien un abrigo o chaqueta, y no hay ninguno en tu armario.',
    aiFailed: 'No hemos podido pedir ayuda al estilista, así que estos outfits se han creado con reglas básicas.',
    riskNeedsAi: 'Los looks atrevidos necesitan al estilista, así que estos outfits son clásicos y sin riesgo.',
    toneDown: (from, to) => `Hemos bajado un tono: ${to} sustituye a ${from} y el look queda más tranquilo.`,
    toneRemoved: (from) => `Hemos bajado un tono quitando ${from}: el resto del look ya se sostiene solo.`,
    look: 'Look',
    titleWithColors: (occasion, colors) => `${occasion} en ${colors}`,
    and: 'y',
    season: { spring: 'la primavera', summer: 'el verano', autumn: 'el otoño', winter: 'el invierno' },
    forSeason: (season) => `Pensado para ${season}.`,
    baseColors: (colors) => `La base ${colors} mantiene el conjunto equilibrado.`,
    coloredGarment: (color) => `Prenda ${color}`,
    newGarment: 'Prenda nueva',
  },
  en: {
    notEnough: 'To create outfits you need at least one top and one bottom (or a dress/jumpsuit) with a category set.',
    noShoes: 'Add some shoes to your wardrobe to get complete outfits.',
    noCoat: "A coat or jacket would be good for this weather, and you don't have one in your wardrobe.",
    aiFailed: "We couldn't reach the stylist, so these outfits were made with basic rules.",
    riskNeedsAi: 'Bold looks need the stylist, so these outfits are classic and risk-free.',
    toneDown: (from, to) => `We toned it down: ${to} replaces ${from} and the look is calmer.`,
    toneRemoved: (from) => `We toned it down by dropping ${from}: the rest of the look holds up on its own.`,
    look: 'Look',
    titleWithColors: (occasion, colors) => `${occasion} in ${colors}`,
    and: 'and',
    season: { spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'winter' },
    forSeason: (season) => `Made for ${season}.`,
    baseColors: (colors) => `The ${colors} base keeps the outfit balanced.`,
    coloredGarment: (color) => `${color} item`,
    newGarment: 'New item',
  },
  it: {
    notEnough:
      'Per creare outfit ti serve almeno una parte di sopra e una di sotto (o un vestito/tuta) con la categoria assegnata.',
    noShoes: 'Aggiungi delle scarpe al tuo armadio per avere outfit completi.',
    noCoat: 'Con questo clima servirebbe un cappotto o una giacca, e nel tuo armadio non ce n’è.',
    aiFailed: 'Non siamo riusciti a contattare lo stilista, quindi questi outfit sono stati creati con regole di base.',
    riskNeedsAi: 'I look audaci richiedono lo stilista, quindi questi outfit sono classici e senza rischio.',
    toneDown: (from, to) => `Abbiamo abbassato il tono: ${to} sostituisce ${from} e il look è più tranquillo.`,
    toneRemoved: (from) => `Abbiamo abbassato il tono togliendo ${from}: il resto del look sta in piedi da solo.`,
    look: 'Look',
    titleWithColors: (occasion, colors) => `${occasion} in ${colors}`,
    and: 'e',
    season: { spring: 'la primavera', summer: 'l’estate', autumn: 'l’autunno', winter: 'l’inverno' },
    forSeason: (season) => `Pensato per ${season}.`,
    baseColors: (colors) => `La base ${colors} tiene il look in equilibrio.`,
    coloredGarment: (color) => `Capo ${color}`,
    newGarment: 'Capo nuovo',
  },
};
