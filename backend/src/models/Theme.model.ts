import {Schema, model, Document} from 'mongoose';
import {artworkKeys, paletteSchema, seasons, themeKey, validSeason} from '../validation/theme.validation';

const tokens = {
  primary: {type: String, required: true}, primaryContrast: {type: String, required: true},
  accent: {type: String, required: true}, surface: {type: String, required: true},
  surfaceAlt: {type: String, required: true}, background: {type: String, required: true},
  text: {type: String, required: true}, mutedText: {type: String, required: true}, border: {type: String, required: true},
};
const colorSchema = new Schema(tokens, {_id: false});
const ThemeSchema = new Schema({
  key: {type: String, required: true, unique: true, immutable: true, validate: (value: string) => themeKey.safeParse(value).success},
  name: {type: String, required: true, trim: true, maxlength: 60},
  tagline: {type: String, default: '', trim: true, maxlength: 100},
  order: {type: Number, default: 0, min: 0, max: 100000, validate: Number.isInteger},
  enabled: {type: Boolean, default: true, validate: function(value: boolean) {return this.key !== 'default' || value;}},
  kind: {type: String, enum: ['STANDARD', 'SEASONAL'], default: 'STANDARD',
    validate: function(value: string) {return (this.key !== 'default' || value === 'STANDARD') && validSeason({kind: value, season: this.season});}},
  season: {type: String, enum: [...seasons, null], default: null},
  palette: {type: new Schema({light: {type: colorSchema, required: true}, dark: {type: colorSchema, required: true}}, {_id: false}),
    required: true, validate: (value: unknown) => paletteSchema.safeParse(value instanceof Document ? value.toObject() : value).success},
  artworkKey: {type: String, enum: artworkKeys, required: true},
  motif: {type: String, enum: ['none', ...artworkKeys], default: 'none'},
  deletedAt: {type: Date, default: null, validate: function(value: Date | null) {return this.key !== 'default' || !value;}},
  updatedBy: {type: Schema.Types.ObjectId, ref: 'User', default: null},
}, {timestamps: true, collection: 'themes'});
ThemeSchema.index({deletedAt: 1, enabled: 1, order: 1, key: 1});
ThemeSchema.index({deletedAt: 1, enabled: 1, kind: 1, season: 1});
export const InterfaceTheme = model('InterfaceTheme', ThemeSchema);
