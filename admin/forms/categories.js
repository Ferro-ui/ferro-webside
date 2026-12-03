import {categoryPageFields} from '../../lib/schema.mjs'
import {renderFields} from './fields.js'
import {siteDoc} from '../store.js'

export const categoriesSection = {
  id: 'kategorier', label: 'Kategorier', hash: '#prosjekter', base: ['categoryPages'],
  intro: 'Overskriften og innledningen på sidene for hver kategori, for eksempel Vaskehaller. Skriv bare det prosjektene i kategorien viser.',
  render: ctx => renderFields(categoryPageFields, siteDoc().current, ctx, []),
}
