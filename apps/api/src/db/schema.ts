import type {
  AdviceContent,
  AdvisorStatus,
  AppearanceProfile,
  AiStatus,
  CutoutStatus,
  TryOnStatus,
  ColorName,
  GarmentCategory,
  Occasion,
  OutfitContext,
  OutfitTension,
  OutfitRole,
  Pattern,
  Season,
  Style,
  UserProfile,
} from '@modanet/shared';
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/**
 * Esquema de la base de datos. Tras cambiarlo ejecuta `npm run db:generate`
 * para crear la migración SQL correspondiente en ./drizzle.
 */

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  locale: text('locale').notNull().default('es'),
  profile: jsonb('profile').$type<UserProfile>().notNull().default({}),
  ...timestamps,
});

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    userAgent: text('user_agent'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const garments = pgTable(
  'garments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull().default('Prenda nueva'),
    category: text('category').$type<GarmentCategory>().notNull().default('other'),
    subcategory: text('subcategory'),
    colors: jsonb('colors').$type<ColorName[]>().notNull().default([]),
    pattern: text('pattern').$type<Pattern>(),
    material: text('material'),
    seasons: jsonb('seasons').$type<Season[]>().notNull().default([]),
    styles: jsonb('styles').$type<Style[]>().notNull().default([]),
    occasions: jsonb('occasions').$type<Occasion[]>().notNull().default([]),
    formality: integer('formality'),
    warmth: integer('warmth'),
    brand: text('brand'),
    notes: text('notes'),
    /** Descripción generada por la IA (también la usa el estilista). */
    description: text('description'),
    favorite: boolean('favorite').notNull().default(false),
    imageKey: text('image_key').notNull(),
    thumbKey: text('thumb_key').notNull(),
    aiStatus: text('ai_status').$type<AiStatus>().notNull().default('pending'),
    aiError: text('ai_error'),
    /** Foto tal y como se subió, guardada al quitar el fondo (así se puede volver atrás). */
    originalKey: text('original_key'),
    cutoutStatus: text('cutout_status').$type<CutoutStatus>().notNull().default('pending'),
    ...timestamps,
  },
  (t) => [index('garments_user_idx').on(t.userId, t.createdAt), index('garments_user_category_idx').on(t.userId, t.category)],
);

export const personalPhotos = pgTable(
  'personal_photos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    imageKey: text('image_key').notNull(),
    thumbKey: text('thumb_key').notNull(),
    isPrimary: boolean('is_primary').notNull().default(false),
    caption: text('caption'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('personal_photos_user_idx').on(t.userId)],
);

export const outfits = pgTable(
  'outfits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    tips: text('tips'),
    context: jsonb('context').$type<OutfitContext>().notNull().default({}),
    source: text('source').$type<'ai' | 'rules' | 'manual'>().notNull(),
    /** Proveedor/modelo que lo generó, útil para comparar calidad más adelante. */
    generator: text('generator'),
    saved: boolean('saved').notNull().default(false),
    rating: integer('rating'),
    /** Imagen de la persona vistiendo el outfit (probador virtual). */
    tryOnKey: text('try_on_key'),
    tryOnStatus: text('try_on_status').$type<TryOnStatus>().notNull().default('none'),
    /** Ficha de tensión de diseño (riesgo): por qué funciona, nivel de atención, prendas clave. */
    tension: jsonb('tension').$type<OutfitTension>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('outfits_user_idx').on(t.userId, t.createdAt)],
);

export const outfitItems = pgTable(
  'outfit_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    outfitId: uuid('outfit_id')
      .notNull()
      .references(() => outfits.id, { onDelete: 'cascade' }),
    garmentId: uuid('garment_id').references(() => garments.id, { onDelete: 'set null' }),
    role: text('role').$type<OutfitRole>().notNull(),
    position: integer('position').notNull().default(0),
  },
  (t) => [index('outfit_items_outfit_idx').on(t.outfitId), index('outfit_items_garment_idx').on(t.garmentId)],
);

export type UserRow = typeof users.$inferSelect;
export type GarmentRow = typeof garments.$inferSelect;
export type PhotoRow = typeof personalPhotos.$inferSelect;
export type OutfitRow = typeof outfits.$inferSelect;
export type OutfitItemRow = typeof outfitItems.$inferSelect;

/** Ajustes que se cambian desde el panel de control (prevalecen sobre el .env). */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/**
 * Cola de trabajos en segundo plano (análisis de prendas, creación de outfits...).
 * Vive en la base de datos: si el servidor se reinicia, lo pendiente se retoma.
 */
/** Cómo es la persona, sacado una vez de sus fotos y reutilizado en el probador y el estilista. */
export const appearanceProfiles = pgTable('appearance_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  status: text('status').$type<AdvisorStatus>().notNull().default('pending'),
  data: jsonb('data').$type<AppearanceProfile>(),
  /** Huella de las fotos con las que se hizo (para saber si han cambiado). */
  photoSig: text('photo_sig'),
  error: text('error'),
  ...timestamps,
});

/** Último informe de consejos de imagen del usuario. */
export const advice = pgTable('advice', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  status: text('status').$type<AdvisorStatus>().notNull().default('pending'),
  lang: text('lang').notNull().default('es'),
  data: jsonb('data').$type<AdviceContent>(),
  /** Huella de los datos usados (perfil + apariencia + armario), para avisar si ya están desfasados. */
  inputSig: text('input_sig'),
  error: text('error'),
  ...timestamps,
});

export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    payload: jsonb('payload').$type<unknown>().notNull(),
    status: text('status').$type<'pending' | 'running' | 'done' | 'failed'>().notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    result: jsonb('result').$type<unknown>(),
    error: text('error'),
    ...timestamps,
  },
  (t) => [index('jobs_status_run_at_idx').on(t.status, t.runAt), index('jobs_user_idx').on(t.userId)],
);
