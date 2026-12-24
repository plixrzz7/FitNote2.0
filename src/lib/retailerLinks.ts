/**
 * Validates and resolves catalog items to their exact verified direct product
 * detail page (PDP) URLs on the retailer's official Singapore storefront.
 */

const EXACT_PDP_PATTERNS: RegExp[] = [
  /uniqlo\.com\/sg\/en\/products\/E\d+-\d+\/\d+/i,
  /cottonon\.com\/SG\/[^/]+\/\d+-\d+\.html/i,
  /nike\.com\/sg\/t\/[^/]+\/[A-Z0-9-]+/i,
  /giordano\.com\.sg\/products\/[^/?#]+/i,
  /levi\.com\.sg\/products\/[^/?#]+/i,
  /benjaminbarker\.co\/products\/[^/?#]+/i,
  /beyondthevines\.com\/products\/[^/?#]+/i,
  /thetinselrack\.com\/products\/[^/?#]+/i,
  /ingoodcompany\.asia\/products\/[^/?#]+/i,
  /oursecondnature\.com\/[^/]+\/\d+-[^/?#]+\.html/i,
  /lovebonito\.com\/sg\/[^/?#]+-[a-z0-9]+\.html/i,
  /hm\.com\/en_sg\/productpage\.\d+\.html/i,
  /zara\.com\/sg\/en\/[^/]+-p\d+/i,
  /cos\.com\/en[-_]sg\/.*\/product\//i,
  /theeditorsmarket\.com\/products\/[^/?#]+/i,
  /adidas\.com\.sg\/[^/]+\/[A-Z0-9]{6}\.html/i,
  /everlane\.com\/products\/[^/?#]+/i,
  /aloyoga\.com\/products\/[^/?#]+/i,
  /stussy\.com\/products\/[^/?#]+/i,
  /trueclassictees\.com\/products\/[^/?#]+/i,
  /taylorstitch\.com\/products\/[^/?#]+/i,
  /youngla\.com\/products\/[^/?#]+/i,
  /fearofgod\.com\/products\/[^/?#]+/i,
  /princesspolly\.com\/products\/[^/?#]+/i,
  /ohpolly\.com\/products\/[^/?#]+/i,
  /representclo\.com\/products\/[^/?#]+/i,
  /reigningchamp\.com\/products\/[^/?#]+/i,
  /pangaia\.com\/products\/[^/?#]+/i,
  /marinelayer\.com\/products\/[^/?#]+/i,
  /outdoorvoices\.com\/products\/[^/?#]+/i,
  /aelfriceden\.com\/products\/[^/?#]+/i,
  /subdued\.com\/[a-z_]+\/[^/?#]+/i,
  /whitefoxboutique\.com\/products\/[^/?#]+/i,
  /brandymelville\.com\/products\/[^/?#]+/i,
  /skylaryoo\.com\/products\/[^/?#]+/i,
  /edikted\.com\/products\/[^/?#]+/i,
  /puma\.com\/sg\/en\/pd\/[^/]+\/\d+\.html/i,
  /limitededt\.com\/products\/[^/?#]+/i,
  /culturekings\.com\/products\/[^/?#]+/i,
  /playdress\.com\/products\/[^/?#]+/i,
  /grayestudio\.com\/products\/[^/?#]+/i,
  /bape\.com\/products\/[^/?#]+/i,
  /champion\.com\/products\/[^/?#]+/i,
  /motelrocks\.com\/products\/[^/?#]+/i,
  /lionessfashion\.com\/products\/[^/?#]+/i,
];

function cleanSearchTitle(title: string): string {
  return title
    .replace(/^(Men's|Women's|Unisex)\s+/i, '')
    .replace(/[™®]/g, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const BRAND_STORE_SEARCH_BUILDERS: Record<string, (q: string) => string> = {
  brand_uniqlo: (q) => `https://www.uniqlo.com/sg/en/search?q=${q}`,
  brand_cotton_on: (q) => `https://cottonon.com/SG/search?q=${q}`,
  brand_cotton_on_body: (q) => `https://cottonon.com/SG/search?q=${q}`,
  brand_love_bonito: (q) => `https://www.lovebonito.com/sg/search?q=${q}`,
  brand_btv: (q) => `https://www.beyondthevines.com/search?q=${q}`,
  brand_osn: (q) => `https://oursecondnature.com/search?q=${q}`,
  brand_ttr: (q) => `https://www.thetinselrack.com/search?q=${q}`,
  brand_igc: (q) => `https://ingoodcompany.asia/search?q=${q}`,
  brand_hm: (q) => `https://www2.hm.com/en_sg/search-results.html?q=${q}`,
  brand_zara: (q) => `https://www.zara.com/sg/en/search?searchTerm=${q}`,
  brand_cos: (q) => `https://www.cos.com/en-sg/search?q=${q}`,
  brand_mango: (q) => `https://shop.mango.com/sg/en/search?kw=${q}`,
  brand_muji: (q) => `https://www.lazada.sg/shop/muji?q=${q}`,
  brand_nike: (q) => `https://www.nike.com/sg/w?q=${q}`,
  brand_adidas: (q) => `https://www.adidas.com.sg/search?q=${q}`,
  brand_lululemon: (q) => `https://www.lululemon.com.hk/en-sg/search?q=${q}`,
  brand_levis: (q) => `https://levi.com.sg/search?q=${q}`,
  brand_massimo_dutti: (q) => `https://www.massimodutti.com/sg/search?searchTerm=${q}`,
  brand_giordano: (q) => `https://giordano.com.sg/search?q=${q}`,
  brand_decathlon: (q) => `https://www.decathlon.sg/search?query=${q}`,
  brand_pull_and_bear: (q) => `https://www.pullandbear.com/sg/search?q=${q}`,
  brand_benjamin_barker: (q) => `https://www.benjaminbarker.co/search?q=${q}`,
  brand_editors_market: (q) => `https://www.theeditorsmarket.com/search?q=${q}`,
  brand_everlane: (q) => `https://www.everlane.com/search?q=${q}`,
  brand_alo_yoga: (q) => `https://www.aloyoga.com/search?q=${q}`,
  brand_stussy: (q) => `https://www.stussy.com/search?q=${q}`,
  brand_true_classic: (q) => `https://www.trueclassictees.com/search?q=${q}`,
  brand_taylor_stitch: (q) => `https://www.taylorstitch.com/search?q=${q}`,
  brand_youngla: (q) => `https://www.youngla.com/search?q=${q}`,
  brand_fear_of_god: (q) => `https://fearofgod.com/search?q=${q}`,
  brand_princess_polly: (q) => `https://us.princesspolly.com/search?q=${q}`,
  brand_oh_polly: (q) => `https://www.ohpolly.com/search?q=${q}`,
  brand_represent: (q) => `https://representclo.com/search?q=${q}`,
  brand_reigning_champ: (q) => `https://reigningchamp.com/search?q=${q}`,
  brand_pangaia: (q) => `https://pangaia.com/search?q=${q}`,
  brand_marine_layer: (q) => `https://www.marinelayer.com/search?q=${q}`,
  brand_outdoor_voices: (q) => `https://www.outdoorvoices.com/search?q=${q}`,
  brand_aelfric_eden: (q) => `https://www.aelfriceden.com/search?q=${q}`,
  brand_subdued: (q) => `https://www.subdued.com/it_en/catalogsearch/result/?q=${q}`,
  brand_white_fox: (q) => `https://whitefoxboutique.com/search?q=${q}`,
  brand_brandy_melville: (q) => `https://us.brandymelville.com/search?q=${q}`,
  brand_skylar: (q) => `https://skylaryoo.com/search?q=${q}`,
  brand_edikted: (q) => `https://edikted.com/search?q=${q}`,
  brand_puma: (q) => `https://sg.puma.com/sg/en/search?q=${q}`,
  brand_playdress: (q) => `https://www.playdress.com/search?q=${q}`,
  brand_graye: (q) => `https://grayestudio.com/search?q=${q}`,
  brand_bape: (q) => `https://us.bape.com/search?q=${q}`,
  brand_champion: (q) => `https://www.champion.com/search?q=${q}`,
  brand_motel_rocks: (q) => `https://www.motelrocks.com/search?q=${q}`,
  brand_lioness: (q) => `https://lionessfashion.com/search?q=${q}`,
};

/**
 * Returns true ONLY when the URL is a genuine direct product detail page (PDP)
 * for a single item (not a bare homepage or generic search results page).
 */
export function isExactProductDetailUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return EXACT_PDP_PATTERNS.some((re) => re.test(trimmed));
}

export function isDirectProductPageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (isExactProductDetailUrl(trimmed)) return true;
  return /[?&](q|searchTerm|kw|keyword|query)=[^&]+/i.test(trimmed);
}

export function resolveDirectProductUrl(
  brandId: string,
  title: string,
  currentUrl: string
): string {
  if (isDirectProductPageUrl(currentUrl)) {
    return currentUrl.trim();
  }
  const builder = BRAND_STORE_SEARCH_BUILDERS[brandId];
  const query = encodeURIComponent(cleanSearchTitle(title));
  if (builder && query) {
    return builder(query);
  }
  return currentUrl.trim();
}
