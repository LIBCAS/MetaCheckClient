/* Import the authoritative ProArc definitions; no ProArc server is needed at runtime. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const proarc = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(root, '../../ProArc/proarc-client');
const JSON6 = require(path.join(proarc, 'node_modules/json-6'));
const source = path.join(proarc, 'src');
const dictionaries = Object.fromEntries(['cs', 'en'].map(lang => [lang, JSON.parse(fs.readFileSync(path.join(source, `assets/i18n/${lang}.json`), 'utf8'))]));
const imported = {};
for (const lang of ['cs','en']) {
  imported[lang] = Object.fromEntries(['mods','lang','role','identifier','pageType'].map(key => [key, dictionaries[lang][key]]));
  imported[lang].page = dictionaries[lang].editor.page;
  imported[lang].identifierEditor = dictionaries[lang].editor.identifier;
  imported[lang].optionLabels = {};
}
const manifest = { source: 'ProArc/proarc-client', files: {}, selectorCorrections: [
  'Template /value selectors bind XML text, not a value element.',
  'Nested subject/name and relatedItem selectors are resolved within their actual parent occurrence.',
  'note/@xlink binds xlink:href, according to the ProArc model key.',
  'part/part binds part/text; unused relatedItem/part/note alias is excluded, as in the ProArc part editor.',
  'Language and role code attributes come from the corresponding ProArc models.'
] };
let optionId = 0;
const labelCache = new Map();
const optionSetCache = new Map();
const optionSets = [];
const optionIndices = new Map();
const assetDir = path.join(root, 'src/assets/proarc-ndk');
fs.mkdirSync(assetDir, { recursive: true });
function record(relative, copy = false) {
  const data = fs.readFileSync(path.join(source, relative));
  manifest.files[relative] = crypto.createHash('sha256').update(data).digest('hex');
  if (copy) fs.writeFileSync(path.join(assetDir, path.basename(relative)), data);
  return data.toString('utf8');
}
function options(values, prefix) {
  const result = values.map(item => {
    const [value, label] = Array.isArray(item) ? item : [item, item];
    const cacheKey = JSON.stringify([prefix, value, label]);
    let id = labelCache.get(cacheKey);
    if (!id) { id = 'o' + ++optionId; labelCache.set(cacheKey, id); }
    for (const lang of ['cs','en']) {
      const dict = prefix ? prefix.split('.').reduce((value, key) => value?.[key], dictionaries[lang]) : dictionaries[lang].mods.option;
      imported[lang].optionLabels[id] = dict?.[value] ?? (lang === 'cs' ? label : value) ?? value;
    }
    return { value: String(value), labelKey: `proarc.optionLabels.${id}`, showCode: prefix === 'lang' || prefix === 'role' };
  });
  const signature = JSON.stringify(result);
  if (optionSetCache.has(signature)) return optionSetCache.get(signature);
  optionSetCache.set(signature, result);
  optionIndices.set(result, optionSets.length);
  optionSets.push(result);
  return result;
}
function normalize(fields, parents = []) {
  return Object.entries(fields).flatMap(([key, raw]) => {
    const parent = parents.at(-1);
    const ids = [...parents, key];
    if (parent === 'part' && key === 'note' && raw.selector?.includes('/location/url/')) return [];
    let labelKey = raw.labelKey || raw.selector || ids.join('/');
    if (!dictionaries.cs.mods[labelKey]) labelKey = labelKey.replace(/^relatedItem\//, '');
    let node = { id: ids.join('/'), kind: 'text', path: [{ name: key }], labelKey: `proarc.mods.${labelKey}` };
    for (const key of ['usage','required','max','defaultValue','description','cols']) if (raw[key] !== undefined) node[key] = raw[key];
    if (raw.fields) {
      node.kind = 'group';
      node.children = normalize(raw.fields, ids);
    } else if (raw.selector?.includes('/@')) {
      node.kind = 'attribute'; node.path = [];
      node.attribute = key.includes(':') ? key : raw.selector.split('/@').at(-1);
      node.max = 1;
    } else if (key === 'value' || (key === parent && ['abstract','note'].includes(parent))) {
      node.path = []; node.max = 1;
    } else if (parent === 'part' && key === 'part') node.path = [{ name: 'text' }];
    else if (key === 'language' && ['language', 'languageOfCataloging'].includes(parent)) {
      node.path = [{ name: 'languageTerm' }]; node.defaultAttributes = { type: 'code', authority: 'iso639-2b' };
      node.options = options(Object.keys(dictionaries.cs.lang), 'lang');
    } else if (key === 'role') {
      node.kind = 'group'; node.path = [{ name: 'role' }];
      node.children = [{ id: `${node.id}/roleTerm`, kind: 'text', path: [{ name: 'roleTerm' }],
        labelKey: node.labelKey, usage: raw.usage, defaultAttributes: { type: 'code', authority: 'marcrelator' },
        options: options(Object.keys(dictionaries.cs.role), 'role') }];
    }
    if (raw.options) node.options = options(raw.options);
    if (key === 'type' && parent === 'identifier') node.options = options(Object.keys(dictionaries.cs.identifier), 'identifier');
    if (node.attribute === 'invalid') node.options = options([['','-'],['yes','Neplatný']]);
    if (parents.includes('abstract') || (parent === 'note' && node.kind === 'text')) node.multiline = true;
    return [node];
  });
}
const profiles = {};
for (const standard of ['rda','aacr']) {
  const relative = `assets/templates/${standard}/NdkMonographVolume.${standard}.template.json6`;
  profiles[standard] = normalize(JSON6.parse(record(relative, true)));
}
record('app/editors/editor-page/editor-page.component.html');
record('app/editors/editor-page/editor-page.component.ts');
record('app/model/page.model.ts');
const pageField = (id, label, xmlPath, extra = {}) => ({ id: `page/${id}`, kind: 'text', path: xmlPath,
  labelKey: `proarc.page.${label}`, ...extra });
function pageOptions(values, category) {
  return options(values.map(value => [value,dictionaries.cs.editor.page[category][value]]), `editor.page.${category}`);
}
profiles.page = [{ id: 'page', kind: 'group', path: [], fixed: true, labelKey: 'proarc.page.title', children: [
  pageField('pageType','type',[{ name: 'genre' }], { kind: 'attribute', attribute: 'type', required: true, usage: 'M',
    options: options(Object.keys(dictionaries.cs.pageType), 'pageType'), max: 1 }),
  pageField('pageIndex','index',[{name:'part'},{name:'detail',attributes:{type:'pageIndex'}},{name:'number'}], {required:true,usage:'M',max:1}),
  pageField('pageNumber','number',[{name:'part'},{name:'detail',attributes:{type:'pageNumber'}},{name:'number'}], {required:true,usage:'M',max:1}),
  pageField('position','position',[{name:'note'}], { options: pageOptions(['left','right','singlePage'], 'positions'), max:1,usage:'O' }),
  pageField('genre','genre',[{name:'genre'}], { required:true,usage:'M', options: pageOptions(['page','reprePage'], 'genres'),max:1 }),
  pageField('note','note',[{name:'physicalDescription'},{name:'note'}], { multiline:true,usage:'O',max:1 }),
] }, { id: 'page/identifier', kind: 'group', path: [{name:'identifier'}], labelKey: 'proarc.page.identifier', children: [
  { id: 'page/identifier/type', kind:'attribute',path:[],attribute:'type',labelKey:'proarc.identifierEditor.type',options:options(Object.keys(dictionaries.cs.identifier),'identifier'),max:1 },
  { id:'page/identifier/value',kind:'text',path:[],labelKey:'proarc.identifierEditor.title',max:1 },
] }];
for (const lang of ['cs','en']) {
  record(`assets/i18n/${lang}.json`);
  const file = path.join(root, `src/assets/i18n/${lang}.json`);
  const dictionary = JSON.parse(fs.readFileSync(file, 'utf8'));
  dictionary.proarc = imported[lang];
  fs.writeFileSync(file, JSON.stringify(dictionary, null, 2) + '\n');
}
for (const lang of ['cs','en']) {
  const check = nodes => nodes.forEach(node => {
    const key = node.labelKey.replace(/^proarc\./,'');
    let value = imported[lang];
    for (const part of key.split('.')) value = value?.[part];
    if (typeof value !== 'string') throw new Error(`Missing ${lang} translation: ${node.labelKey}`);
    if (node.children) check(node.children);
  });
  Object.values(profiles).forEach(check);
}
fs.writeFileSync(path.join(root, 'src/app/pages/batch/ndk-definitions.generated.ts'),
  '// Generated by scripts/import-proarc-ndk.cjs from ProArc sources.\nimport { NdkDefinition, NdkOption, NdkProfile } from "./ndk-definition";\n'
  + 'const NDK_OPTIONS: readonly (readonly NdkOption[])[] = ' + JSON.stringify(optionSets, null, 2) + ';\n'
  + 'export const NDK_DEFINITIONS: Readonly<Record<NdkProfile, readonly NdkDefinition[]>> = '
  + JSON.stringify(profiles, (key, value) => key === 'options' ? `__ndk_options_${optionIndices.get(value)}__` : value, 2)
    .replace(/"__ndk_options_(\d+)__"/g, 'NDK_OPTIONS[$1]') + ';\n');
fs.writeFileSync(path.join(assetDir, 'source-manifest.json'), JSON.stringify(manifest,null,2)+'\n');
console.log('Imported ProArc NDK page and monograph volume profiles (RDA/AACR), options and translations.');
