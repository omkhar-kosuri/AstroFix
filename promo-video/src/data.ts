// Single source of truth for every word shown or spoken in the video.
export const FPS = 30;
export const CEMENT_BRICKS_CONFIRMED = true; // confirmed by the owner

export const INCLUDE_STEEL = false; // removed at the owner's request

export const BUSINESS = {
  nameEn: 'M. VINOD KUMAR',
  nameTe: 'ఎం. వినోద్ కుమార్',
  tagEn: 'ALL BUILDING MATERIAL SUPPLIERS',
  tagTe: 'అన్ని రకాల భవన నిర్మాణ సామగ్రి సరఫరాదారులు',
  phones: ['9247191154', '9441410128', '9000314232'],
  addressEn: 'TSIIC Colony, IDA Jeedimetla, Hyderabad - 500 055.',
  addressTe: ['టీఎస్ఐఐసీ కాలనీ, ఐడీఏ జీడిమెట్ల,', 'హైదరాబాద్ - 500 055.'],
};

export type Kind = 'intro' | 'brand' | 'material' | 'transport' | 'recap' | 'contact';
export type SceneDef = {
  id: string; kind: Kind; seconds: number;
  te?: string; en?: string; mm?: number;
  /** spoken line */ vo: string;
  /** on-screen subtitle, one entry per caption */ subs: string[];
};

const all: SceneDef[] = [
  { id: 'intro', kind: 'intro', seconds: 7, vo: 'ఇల్లు కట్టుకుంటున్నారా? నిర్మాణానికి కావాల్సిన సామగ్రి కోసం చూస్తున్నారా?', subs: ['ఇల్లు కట్టుకుంటున్నారా?', 'నిర్మాణానికి కావాల్సిన సామగ్రి కోసం చూస్తున్నారా?'] },
  { id: 'brand', kind: 'brand', seconds: 7, vo: 'ఎం. వినోద్ కుమార్. అన్ని రకాల భవన నిర్మాణ సామగ్రి సరఫరాదారులు.', subs: [] },
  { id: 'steel', kind: 'material', seconds: 7, te: 'స్టీల్', en: 'Steel (TMT Steel Rods)', vo: 'పిల్లర్లకు, స్లాబులకు కావాల్సిన టీఎంటీ స్టీల్ రాడ్లు.', subs: ['పిల్లర్లకు, స్లాబులకు కావాల్సిన టీఎంటీ స్టీల్ రాడ్లు.'] },
  { id: 'sand', kind: 'material', seconds: 6, te: 'ఇసుక', en: 'Sand', vo: 'కాంక్రీటుకు, గోడల కట్టుబడికి ఇసుక.', subs: ['కాంక్రీటుకు, గోడల కట్టుబడికి ఇసుక.'] },
  { id: 'robosand', kind: 'material', seconds: 6, te: 'రోబో సాండ్', en: 'Robo Sand', vo: 'రోబో సాండ్ కూడా మా వద్ద లభిస్తుంది.', subs: ['రోబో సాండ్ కూడా మా వద్ద లభిస్తుంది.'] },
  { id: 'redbricks', kind: 'material', seconds: 6, te: 'ఎర్ర ఇటుకలు', en: 'Red Bricks', vo: 'గోడల నిర్మాణానికి ఎర్ర ఇటుకలు.', subs: ['గోడల నిర్మాణానికి ఎర్ర ఇటుకలు.'] },
  { id: 'cementbricks', kind: 'material', seconds: 6, te: 'సిమెంట్ ఇటుకలు', en: 'Cement Bricks', vo: 'సిమెంట్ ఇటుకలు కూడా లభిస్తాయి.', subs: ['సిమెంట్ ఇటుకలు కూడా లభిస్తాయి.'] },
  { id: 'metal10', kind: 'material', seconds: 6, mm: 10, te: '10 ఎం.ఎం. మెటల్', en: '10 mm Metal Aggregates', vo: 'సన్న కంకర కావాలా? పది ఎం.ఎం. మెటల్.', subs: ['సన్న కంకర కావాలా? 10 ఎం.ఎం. మెటల్.'] },
  { id: 'metal20', kind: 'material', seconds: 6, mm: 20, te: '20 ఎం.ఎం. మెటల్', en: '20 mm Metal Aggregates', vo: 'కాంక్రీటు పనులకు ఇరవై ఎం.ఎం. మెటల్.', subs: ['కాంక్రీటు పనులకు 20 ఎం.ఎం. మెటల్.'] },
  { id: 'metal40', kind: 'material', seconds: 6, mm: 40, te: '40 ఎం.ఎం. మెటల్', en: '40 mm Metal Aggregates', vo: 'పునాది పనులకు నలభై ఎం.ఎం. మెటల్.', subs: ['పునాది పనులకు 40 ఎం.ఎం. మెటల్.'] },
  { id: 'tractor', kind: 'transport', seconds: 6, te: 'ట్రాక్టర్', en: 'Tractor', vo: 'సామగ్రి రవాణాకు ట్రాక్టర్ సౌకర్యం ఉంది.', subs: ['సామగ్రి రవాణాకు ట్రాక్టర్ సౌకర్యం ఉంది.'] },
  { id: 'tipper', kind: 'transport', seconds: 7, te: 'టిప్పర్', en: 'Tipper', vo: 'టిప్పర్ సౌకర్యం కూడా ఉంది.', subs: ['టిప్పర్ సౌకర్యం కూడా ఉంది.'] },
  { id: 'lorry', kind: 'transport', seconds: 6, te: 'లారీ', en: 'Lorry', vo: 'అలాగే లారీ రవాణా సౌకర్యం కూడా ఉంది.', subs: ['అలాగే లారీ రవాణా సౌకర్యం కూడా ఉంది.'] },
  { id: 'recap', kind: 'recap', seconds: 8, vo: 'ఇసుక, రోబో సాండ్, ఇటుకలు, మెటల్. అన్నీ ఒకే చోట.', subs: ['ఇసుక, రోబో సాండ్, ఇటుకలు, మెటల్. అన్నీ ఒకే చోట.'] },
  { id: 'contact', kind: 'contact', seconds: 14, vo: 'వివరాలకు ఇప్పుడే కాల్ చేయండి. తొమ్మిది రెండు నాలుగు ఏడు ఒకటి, తొమ్మిది ఒకటి ఒకటి ఐదు నాలుగు. టీఎస్ఐఐసీ కాలనీ, ఐడీఏ జీడిమెట్ల, హైదరాబాద్.', subs: [] },
];
export const ALL_SCENES = all;
export const timeline = (cement: boolean) => {
  let from = 0;
  return all.filter((s) => cement || s.id !== 'cementbricks').filter((s) => INCLUDE_STEEL || s.id !== 'steel').map((s) => {
    const frames = Math.round(s.seconds * FPS);
    const r = { ...s, from, frames };
    from += frames;
    return r;
  });
};
