import {Schema, model} from 'mongoose';
import {themeKey} from '../validation/theme.validation';

const SiteAppearanceSchema = new Schema({
  _id: {type: String, enum: ['site'], default: 'site'},
  seasonalEnabled: {type: Boolean, default: true},
  activeSeasonalThemeKey: {type: String, default: null, validate: (value: string | null) => value === null || themeKey.safeParse(value).success},
  defaultThemeKey: {type: String, default: 'default', validate: (value: string) => themeKey.safeParse(value).success},
  updatedBy: {type: Schema.Types.ObjectId, ref: 'User', default: null},
  version: {type: Number, default: 0},
}, {timestamps: true, collection: 'site_appearance'});
export const SiteAppearance = model('SiteAppearance', SiteAppearanceSchema);
