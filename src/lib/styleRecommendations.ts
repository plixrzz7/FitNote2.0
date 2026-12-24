import type {
  FitProfile,
  Product,
  ProfileFrameSomatotype,
  ShopperDepartment,
} from '../types/fitnote';

export type CatalogGroup = 'Tops' | 'Bottoms' | 'Jackets' | 'Dresses';

export const CATALOG_GROUP_ORDER: readonly CatalogGroup[] = [
  'Tops',
  'Bottoms',
  'Jackets',
  'Dresses',
];

export const CATALOG_GROUP_CATEGORIES: Record<CatalogGroup, readonly string[]> = {
  Tops: ['Tops', 'Button-ups'],
  Bottoms: ['Trousers', 'Shorts'],
  Jackets: ['Outerwear'],
  Dresses: ['Dresses', 'Skirts'],
};

export function getCatalogGroupForCategory(category: string): CatalogGroup {
  if (category === 'Trousers' || category === 'Shorts') return 'Bottoms';
  if (category === 'Outerwear') return 'Jackets';
  if (category === 'Dresses' || category === 'Skirts') return 'Dresses';
  return 'Tops';
}

export function productMatchesCatalogGroup(
  product: Pick<Product, 'category'>,
  group: CatalogGroup
): boolean {
  return CATALOG_GROUP_CATEGORIES[group].includes(product.category);
}

export type StyleMatchTier = 'top' | 'great' | 'good' | 'other';

export interface ProductStyleScore {
  tier: StyleMatchTier;
  tierRank: number; // 0 = top, 1 = great, 2 = good, 3 = other
  score: number;
  label: string | null;
  reason: string | null;
}

export interface CategoryStyleGuidance {
  group: CatalogGroup;
  headline: string;
  recommendedTypes: string[];
  recommendedFits: string[];
  summary: string;
}

export function inferProfileSomatotype(
  profile: FitProfile | null | undefined
): ProfileFrameSomatotype {
  if (!profile) return 'balanced_average';
  if (profile.frame_somatotype) return profile.frame_somatotype;

  const build = (profile.detected_build ?? '').toLowerCase();
  if (build.includes('lean') || build.includes('slim') || build.includes('narrow')) {
    return 'lean_slim';
  }
  if (build.includes('athletic') || build.includes('taper')) {
    return 'athletic_taper';
  }
  if (build.includes('curvy') || build.includes('full')) {
    return 'curvy_full';
  }
  if (build.includes('broad') || build.includes('muscular') || build.includes('wide')) {
    return 'broad_muscular';
  }

  // Fallback inference from raw measurements when profile was entered manually
  const chest = profile.chest_cm ?? 0;
  const waist = profile.waist_cm ?? 0;
  const hips = profile.hips_cm ?? 0;
  const dept = profile.department ?? 'Unisex';

  if (chest > 0 && waist > 0) {
    const drop = chest - waist;
    if (dept === 'Women') {
      if (hips > 0 && hips - waist >= 26 && chest <= 96) return 'curvy_full';
      if (chest <= 86 && waist <= 70) return 'lean_slim';
      if (drop >= 20 && waist <= 74) return 'athletic_taper';
      if (hips >= 104 || chest >= 102) return 'curvy_full';
    } else {
      if (chest <= 94 && waist <= 78) return 'lean_slim';
      if (drop >= 17 && chest >= 95) return 'athletic_taper';
      if (chest >= 108 || waist >= 96) return 'broad_muscular';
    }
  }

  return 'balanced_average';
}

function getEffectiveDepartment(
  profile: FitProfile | null | undefined,
  fallback?: ShopperDepartment
): ShopperDepartment {
  if (profile?.department === 'Women' || profile?.department === 'Men') {
    return profile.department;
  }
  return fallback ?? 'Unisex';
}

export function getBuildDisplayLabel(profile: FitProfile | null | undefined): string {
  if (profile?.detected_build && profile.detected_build.trim()) {
    return profile.detected_build.trim();
  }
  const soma = inferProfileSomatotype(profile);
  if (soma === 'lean_slim') return 'lean slim frame';
  if (soma === 'athletic_taper') return 'athletic frame';
  if (soma === 'curvy_full') return 'curvy frame';
  if (soma === 'broad_muscular') return 'broad frame';
  return 'balanced frame';
}

export function getCategoryStyleGuidance(
  group: CatalogGroup,
  profile: FitProfile | null | undefined
): CategoryStyleGuidance {
  const soma = inferProfileSomatotype(profile);
  const dept = getEffectiveDepartment(profile);
  const isWomen = dept === 'Women';
  const isMen = dept === 'Men';

  if (group === 'Tops') {
    if (isWomen) {
      if (soma === 'lean_slim') {
        return {
          group,
          headline: 'Tank & sleeveless tops, fitted ribbed tees',
          recommendedTypes: ['Tank & sleeveless', 'Fitted ribbed tee', 'Cropped top'],
          recommendedFits: profile?.style_advice?.best_top_cuts ?? ['Fitted', 'Regular'],
          summary: 'Clean sleeveless lines and fitted ribbed tops highlight your lean frame without excess bulk.',
        };
      }
      if (soma === 'athletic_taper') {
        return {
          group,
          headline: 'Sleeveless tanks, scoop/V-neck knits, tailored tops',
          recommendedTypes: ['Tank & sleeveless', 'V-neck / scoop knit', 'Tailored shirt'],
          recommendedFits: profile?.style_advice?.best_top_cuts ?? ['Fitted', 'Regular'],
          summary: 'Contoured sleeveless and V-neck silhouettes flatter your shoulder-to-waist taper.',
        };
      }
      if (soma === 'curvy_full') {
        return {
          group,
          headline: 'Wrap & V-neck tops, soft-draping blouses, fitted knits',
          recommendedTypes: ['Wrap / V-neck top', 'Soft blouse', 'Fitted knit'],
          recommendedFits: profile?.style_advice?.best_top_cuts ?? ['Fitted', 'Tailored Regular'],
          summary: 'Defined necklines and soft drape skim smoothly over your bust and shape the waist.',
        };
      }
      return {
        group,
        headline: 'Fitted basics, tank tops, crisp button-ups',
        recommendedTypes: ['Fitted tee', 'Tank & sleeveless', 'Classic shirt'],
        recommendedFits: profile?.style_advice?.best_top_cuts ?? ['Fitted', 'Regular', 'Relaxed'],
        summary: 'Balanced proportions suit fitted essentials, tanks, and neatly tucked relaxed shirts.',
      };
    }

    // Men & Unisex
    if (soma === 'lean_slim') {
      return {
        group,
        headline: 'Slim fit tees, structured polos, heavyweight crews',
        recommendedTypes: ['Slim fit tee', 'Structured polo', 'Henley / knit'],
        recommendedFits: profile?.style_advice?.best_top_cuts ?? ['Slim', 'Regular'],
        summary: 'Slim and structured regular tees frame your chest and shoulders cleanly without sagging.',
      };
    }
    if (soma === 'athletic_taper') {
      return {
        group,
        headline: 'Slim fit tees, knit polos, tailored shirts',
        recommendedTypes: ['Slim fit tee', 'Knit polo', 'Tailored shirt'],
        recommendedFits: profile?.style_advice?.best_top_cuts ?? ['Fitted', 'Regular'],
        summary: 'Tailored slim tees and polos accentuate your natural chest-to-waist taper.',
      };
    }
    if (soma === 'broad_muscular') {
      return {
        group,
        headline: 'Regular heavyweight tees, camp-collar shirts, relaxed knits',
        recommendedTypes: ['Regular tee', 'Camp-collar shirt', 'Relaxed knit'],
        recommendedFits: profile?.style_advice?.best_top_cuts ?? ['Regular', 'Relaxed'],
        summary: 'Structured regular and relaxed tops give your chest and shoulders clean breathing room.',
      };
    }
    return {
      group,
      headline: isMen ? 'Regular & slim crew tees, polos, crisp shirts' : 'Versatile crew tees, fitted tanks, crisp shirts',
      recommendedTypes: isMen
        ? ['Regular / slim tee', 'Polo shirt', 'Oxford shirt']
        : ['Crew tee', 'Tank & sleeveless', 'Classic shirt'],
      recommendedFits: profile?.style_advice?.best_top_cuts ?? ['Regular', 'Relaxed'],
      summary: 'Clean regular and slim-cut staples give sharp everyday proportion across your frame.',
    };
  }

  if (group === 'Bottoms') {
    if (isWomen) {
      if (soma === 'lean_slim') {
        return {
          group,
          headline: 'Wide-leg trousers, straight jeans, tailored shorts',
          recommendedTypes: ['Wide-leg trouser', 'Straight jean', 'High-rise short'],
          recommendedFits: profile?.style_advice?.best_bottom_cuts ?? ['High-Rise Wide-Leg', 'Straight Leg'],
          summary: 'High-rise wide-leg and straight cuts add effortless volume and lengthen your silhouette.',
        };
      }
      if (soma === 'curvy_full') {
        return {
          group,
          headline: 'High-rise wide-leg pants, stretch straight jeans',
          recommendedTypes: ['High-rise wide-leg', 'Straight jean', 'Pleated trouser'],
          recommendedFits: profile?.style_advice?.best_bottom_cuts ?? ['High-Rise Wide-Leg', 'Straight Leg'],
          summary: 'High-waisted wide and straight cuts anchor the natural waist and drape cleanly over hips.',
        };
      }
      return {
        group,
        headline: 'Straight-leg jeans, relaxed cargos, tailored trousers',
        recommendedTypes: ['Straight jean', 'Wide-leg trouser', 'Relaxed short'],
        recommendedFits: profile?.style_advice?.best_bottom_cuts ?? ['Straight Leg', 'Relaxed'],
        summary: 'Straight and relaxed high-rise bottoms balance shoulders and pair easily with fitted tops.',
      };
    }

    if (soma === 'athletic_taper') {
      return {
        group,
        headline: 'Athletic tapered chinos, straight-leg jeans, tailored shorts',
        recommendedTypes: ['Tapered chino', 'Straight jean', 'Chino / athletic short'],
        recommendedFits: profile?.style_advice?.best_bottom_cuts ?? ['Athletic Tapered', 'Straight Leg'],
        summary: 'Tapered and straight cuts give thighs comfortable room while finishing neatly at the ankle.',
      };
    }
    if (soma === 'broad_muscular') {
      return {
        group,
        headline: 'Relaxed straight jeans, mid-rise chinos, loose shorts',
        recommendedTypes: ['Relaxed straight jean', 'Mid-rise chino', 'Relaxed short'],
        recommendedFits: profile?.style_advice?.best_bottom_cuts ?? ['Straight Leg', 'Relaxed Straight'],
        summary: 'Straight and relaxed-straight legs balance a broader upper frame without clinging.',
      };
    }
    return {
      group,
      headline: 'Straight jeans, relaxed tapered chinos, versatile shorts',
      recommendedTypes: ['Straight jean', 'Tapered chino', 'Everyday short'],
      recommendedFits: profile?.style_advice?.best_bottom_cuts ?? ['Straight Leg', 'Relaxed Tapered'],
      summary: 'Straight and relaxed-tapered bottoms deliver clean lines with balanced leg volume.',
    };
  }

  if (group === 'Jackets') {
    if (isWomen) {
      if (soma === 'lean_slim') {
        return {
          group,
          headline: 'Cropped jackets, denim truckers, structured blazers',
          recommendedTypes: ['Cropped jacket', 'Denim trucker', 'Tailored blazer'],
          recommendedFits: ['Cropped', 'Structured Regular'],
          summary: 'Shorter, structured layers define your waist and add shoulder presence cleanly.',
        };
      }
      if (soma === 'curvy_full') {
        return {
          group,
          headline: 'Tailored blazers, belted coats, draped trenches',
          recommendedTypes: ['Tailored blazer', 'Belted trench', 'Soft cardigan'],
          recommendedFits: ['Tailored', 'Belted'],
          summary: 'Open structured lapels and waist-defining outer layers lengthen your silhouette.',
        };
      }
      return {
        group,
        headline: 'Tailored blazers, clean bombers, utility overshirts',
        recommendedTypes: ['Tailored blazer', 'Bomber jacket', 'Overshirt'],
        recommendedFits: ['Regular', 'Cropped'],
        summary: 'Versatile structured jackets layer cleanly over fitted or relaxed tops.',
      };
    }

    if (soma === 'lean_slim') {
      return {
        group,
        headline: 'Overshirts, cropped bombers, denim trucker jackets',
        recommendedTypes: ['Utility overshirt', 'Bomber jacket', 'Denim trucker'],
        recommendedFits: ['Regular', 'Structured Boxy'],
        summary: 'Crisp structured layers build balanced shoulder width without looking oversized.',
      };
    }
    if (soma === 'athletic_taper') {
      return {
        group,
        headline: 'Bomber jackets, athletic zip jackets, tailored blazers',
        recommendedTypes: ['Bomber jacket', 'Zip jacket', 'Tailored blazer'],
        recommendedFits: ['Regular', 'Fitted'],
        summary: 'Clean shoulder seams and tapered hems highlight your athletic build effortlessly.',
      };
    }
    return {
      group,
      headline: 'Utility overshirts, relaxed work jackets, clean parkas',
      recommendedTypes: ['Overshirt', 'Work / coach jacket', 'Parka / windbreaker'],
      recommendedFits: ['Regular', 'Relaxed'],
      summary: 'Straight-cut outer layers give chest and shoulders effortless mobility.',
    };
  }

  // Dresses (& Skirts)
  if (soma === 'lean_slim') {
    return {
      group,
      headline: 'Bias-cut midi dresses, pleated mini skirts, fitted knits',
      recommendedTypes: ['Bias-cut / satin midi', 'Pleated / A-line skirt', 'Mini dress'],
      recommendedFits: ['Fitted', 'A-Line'],
      summary: 'Defined waists, bias drapes, and structured pleats add fluid shape and vertical length.',
    };
  }
  if (soma === 'curvy_full') {
    return {
      group,
      headline: 'Wrap & belted midi dresses, bias-cut satin, A-line skirts',
      recommendedTypes: ['Wrap / belted midi', 'Bias-cut satin', 'A-line skirt'],
      recommendedFits: ['Fitted Waist', 'Flowing'],
      summary: 'Waist-cinching midis and fluid skirts balance curves while skimming smoothly.',
    };
  }
  return {
    group,
    headline: 'Shirt dresses, sleeveless midi dresses, tailored skirts',
    recommendedTypes: ['Shirt dress', 'Sleeveless midi', 'Tailored skirt'],
    recommendedFits: ['Regular', 'Belted'],
    summary: 'Clean-waisted midi dresses and tailored skirts give effortless everyday polish.',
  };
}

function scoreFitAlignment(
  text: string,
  desiredCuts: string[],
  preference: FitProfile['preference']
): number {
  let bonus = 0;
  const cutsLower = desiredCuts.map((c) => c.toLowerCase());

  const wantsSlim =
    cutsLower.some((c) => c.includes('slim') || c.includes('fitted')) || preference === 'fitted';
  const wantsRegular =
    cutsLower.some((c) => c.includes('regular') || c.includes('tailored')) ||
    preference === 'regular';
  const wantsRelaxed =
    cutsLower.some((c) => c.includes('relaxed') || c.includes('boxy') || c.includes('wide')) ||
    preference === 'relaxed' ||
    preference === 'oversized';

  const isSlimItem = /\b(slim|fitted|bodycon|tight|ribbed|contour|sculpt|second-skin|skinny|cropped)\b/.test(text);
  const isRegularItem = /\b(regular|tailored|classic|straight|structured)\b/.test(text);
  const isOversizedItem = /\b(oversized|baggy|loose|slouchy|super wide|parachute)\b/.test(text);
  const isRelaxedItem = /\b(relaxed|boxy|wide-leg|wide leg|barrel|flowy)\b/.test(text);

  if (wantsSlim) {
    if (isSlimItem) bonus += 26;
    if (isOversizedItem && !wantsRelaxed) bonus -= 14;
  }
  if (wantsRegular && isRegularItem) bonus += 16;
  if (wantsRelaxed) {
    if (isRelaxedItem || (preference === 'oversized' && isOversizedItem)) bonus += 22;
    else if (isOversizedItem) bonus += 12;
  }

  return bonus;
}

export function scoreProductForProfile(
  product: Pick<Product, 'title' | 'category' | 'fit_label' | 'fabric' | 'description' | 'gender_context'>,
  profile: FitProfile | null | undefined
): ProductStyleScore {
  if (!profile) {
    return { tier: 'other', tierRank: 3, score: 0, label: null, reason: null };
  }

  const soma = inferProfileSomatotype(profile);
  const dept = getEffectiveDepartment(profile);
  const isWomen = dept === 'Women';
  const group = getCatalogGroupForCategory(product.category);
  const titleLower = product.title.toLowerCase();
  const fitLower = (product.fit_label ?? '').toLowerCase();
  const text = `${titleLower} ${fitLower} ${(product.description ?? '').toLowerCase()}`;

  let score = 0;
  let baseTypeScore = 0;
  let bestTypeLabel: string | null = null;
  let bestReason: string | null = null;

  const setBest = (pts: number, label: string, reason: string) => {
    score += pts;
    if (pts > baseTypeScore) baseTypeScore = pts;
    if (!bestTypeLabel || pts >= 40) {
      bestTypeLabel = label;
      bestReason = reason;
    }
  };

  if (group === 'Tops') {
    const isTankOrSleeveless = /\b(tank|sleeveless|cami|camisole|halter|strapless|tube|singlet|muscle tee|vest top)\b/.test(titleLower);
    const isSlimTee =
      (/\b(slim|fitted|baby tee|ribbed|contour|tight|sculpt|compression|muscle)\b/.test(text) &&
        /\b(tee|t-shirt|shirt|top|long sleeve|long-sleeve)\b/.test(titleLower)) ||
      /\b(slim fit|fitted)\b/.test(fitLower);
    const isCropped = /\b(crop|cropped)\b/.test(titleLower);
    const isWrapOrVNeck = /\b(wrap|v-neck|v neck|scoop|square neck|sweetheart|off-shoulder|blouse|ruched)\b/.test(titleLower);
    const isPolo = /\bpolo\b/.test(titleLower);
    const isHenley = /\bhenley\b/.test(titleLower);
    const isShirt = product.category === 'Button-ups' || /\b(oxford|poplin|linen shirt|camp collar|resort shirt|button)\b/.test(titleLower);
    const isHoodieOrHeavyOversized = /\b(hoodie|sweatshirt|oversized|baggy)\b/.test(titleLower);
    const isBoxyHeavy = /\b(boxy|heavyweight|airism cotton oversized|relaxed)\b/.test(text);

    if (isWomen) {
      if (soma === 'lean_slim' || soma === 'athletic_taper') {
        if (isTankOrSleeveless) {
          setBest(55, 'Tank & sleeveless', 'Highlights your lean shoulder line');
        } else if (isCropped && (isSlimTee || isWrapOrVNeck)) {
          setBest(50, 'Cropped fitted cut', 'Defines the waist and lengthens your frame');
        } else if (isSlimTee) {
          setBest(46, 'Fitted top', 'Clean close drape flatters your proportions');
        } else if (isWrapOrVNeck) {
          setBest(42, 'Sculpted neckline', 'Frames collarbones and waist cleanly');
        } else if (isCropped) {
          setBest(36, 'Cropped silhouette', 'Balanced hem length for your frame');
        } else if (isShirt) {
          setBest(30, 'Crisp shirt', 'Adds light structure');
        } else if (isHoodieOrHeavyOversized) {
          score -= 12;
        }
      } else if (soma === 'curvy_full') {
        if (isWrapOrVNeck) {
          setBest(54, 'Wrap / V-neck', 'Defines the waist and balances curves');
        } else if (isShirt) {
          setBest(42, 'Draping shirt', 'Smooth vertical line over the torso');
        } else if (isTankOrSleeveless && /\b(rib|fitted|scoop|v-neck|knit)\b/.test(titleLower)) {
          setBest(40, 'Fitted knit tank', 'Clean support without extra volume');
        } else if (isSlimTee) {
          setBest(34, 'Fitted knit', 'Follows your natural waistline');
        } else if (isHoodieOrHeavyOversized) {
          score -= 12;
        }
      } else {
        // balanced_average women
        if (isTankOrSleeveless) {
          setBest(48, 'Tank & sleeveless', 'Clean flattering silhouette for balanced frames');
        } else if (isSlimTee) {
          setBest(44, 'Fitted staple', 'Sharp everyday drape');
        } else if (isShirt) {
          setBest(40, 'Classic shirt', 'Versatile tailored line');
        } else if (isWrapOrVNeck) {
          setBest(38, 'Flattering neckline', 'Balanced waist-to-shoulder ratio');
        }
      }
    } else {
      // Men & Unisex
      if (soma === 'athletic_taper' || soma === 'lean_slim') {
        if (isSlimTee && (titleLower.includes('tee') || titleLower.includes('t-shirt') || isPolo)) {
          setBest(56, 'Slim fit tee', 'Clean chest & shoulder line tailored to your build');
        } else if (isPolo) {
          setBest(48, 'Structured polo', 'Frames shoulders and chest cleanly');
        } else if (isHenley) {
          setBest(46, 'Fitted henley', 'Adds definition across the upper chest');
        } else if (isSlimTee) {
          setBest(44, 'Slim / fitted cut', 'Sharp silhouette with minimal excess fabric');
        } else if (isShirt) {
          setBest(40, 'Tailored shirt', 'Structured collar adds crisp presence');
        } else if (soma === 'lean_slim' && isBoxyHeavy && !isHoodieOrHeavyOversized) {
          setBest(34, 'Structured boxy cut', 'Adds subtle width through the shoulders');
        } else if (isHoodieOrHeavyOversized) {
          score -= 10;
        }
      } else if (soma === 'broad_muscular') {
        if (isShirt && /\b(camp|resort|relaxed|linen|open)\b/.test(text)) {
          setBest(52, 'Relaxed open collar', 'Gives shoulders & chest clean breathing room');
        } else if (isBoxyHeavy && (titleLower.includes('tee') || titleLower.includes('t-shirt'))) {
          setBest(48, 'Heavyweight tee', 'Hangs straight off broader shoulders');
        } else if (isPolo) {
          setBest(42, 'Regular polo', 'Clean athletic frame');
        } else if (isHenley) {
          setBest(38, 'Regular henley', 'Comfortable chest line');
        } else if (isSlimTee) {
          score -= 10;
        }
      } else {
        // balanced_average men / unisex
        if (isSlimTee && (titleLower.includes('tee') || titleLower.includes('t-shirt'))) {
          setBest(50, 'Slim / clean tee', 'Versatile everyday cut for balanced builds');
        } else if (isPolo) {
          setBest(46, 'Classic polo', 'Sharp structured collar');
        } else if (isHenley) {
          setBest(42, 'Henley knit', 'Subtle chest structure');
        } else if (isShirt) {
          setBest(40, 'Tailored shirt', 'Clean smart-casual drape');
        }
      }
    }

    score += scoreFitAlignment(
      text,
      profile.style_advice?.best_top_cuts ?? [],
      profile.preference
    );
  } else if (group === 'Bottoms') {
    const isWide = /\b(wide|wide-leg|wide leg|palazzo|barrel|pleated|baggy|loose)\b/.test(text);
    const isStraight = /\b(straight|501|classic jean)\b/.test(text);
    const isTapered = /\b(taper|tapered|slim|511|athletic)\b/.test(text);
    const isHighRise = /\b(high-rise|high rise|high-waist|high waist|high-waisted)\b/.test(text);
    const isShorts = product.category === 'Shorts';
    const isCargo = /\b(cargo|utility)\b/.test(titleLower);
    const isTailored = /\b(trouser|chino|tailored|pleated)\b/.test(titleLower);
    const isSweat = /\b(sweatpant|jogger|track pant|pyjama)\b/.test(titleLower);

    if (isWomen) {
      if (soma === 'lean_slim' || soma === 'curvy_full') {
        if (isWide && isHighRise) {
          setBest(55, 'High-rise wide-leg', 'Balances proportions and lengthens legs');
        } else if (isWide) {
          setBest(48, 'Wide-leg cut', 'Adds effortless drape and leg balance');
        } else if (isStraight && isHighRise) {
          setBest(46, 'High-rise straight', 'Defines the waist with a clean vertical line');
        } else if (isStraight) {
          setBest(40, 'Straight leg', 'Timeless balanced silhouette');
        } else if (isTailored) {
          setBest(36, 'Tailored trouser', 'Polished waist-to-hem line');
        } else if (isShorts && isHighRise) {
          setBest(34, 'High-rise shorts', 'Lengthens the leg line');
        } else if (isSweat) {
          score -= 6;
        }
      } else {
        if (isStraight) {
          setBest(50, 'Straight leg', 'Clean balanced line from hip to hem');
        } else if (isWide) {
          setBest(44, 'Wide-leg balance', 'Pairs effortlessly with fitted tops');
        } else if (isCargo) {
          setBest(38, 'Relaxed cargo', 'Adds structured volume below the waist');
        } else if (isTailored) {
          setBest(36, 'Tailored cut', 'Crisp everyday drape');
        }
      }
    } else {
      if (soma === 'athletic_taper') {
        if (isTapered && !isShorts) {
          setBest(54, 'Athletic tapered', 'Room in the thigh with a clean ankle taper');
        } else if (isStraight && !isShorts) {
          setBest(48, 'Straight leg', 'Balanced drape for muscular thighs');
        } else if (isTailored) {
          setBest(42, 'Tailored chino', 'Clean everyday structure');
        } else if (isShorts && !isSweat) {
          setBest(34, 'Clean-cut shorts', 'Balanced mid-thigh length');
        }
      } else if (soma === 'broad_muscular') {
        if (isStraight) {
          setBest(52, 'Straight leg', 'Anchors a broader upper frame evenly');
        } else if (isWide) {
          setBest(46, 'Relaxed straight', 'Clean roomy silhouette with zero cling');
        } else if (isTailored) {
          setBest(40, 'Mid-rise trouser', 'Smooth clean line');
        }
      } else {
        if (isStraight) {
          setBest(50, 'Straight leg', 'Sharp everyday proportion');
        } else if (isTapered) {
          setBest(46, 'Relaxed tapered', 'Clean trim finish at the ankle');
        } else if (isTailored) {
          setBest(42, 'Tailored chino', 'Clean structure');
        } else if (isWide) {
          setBest(36, 'Wide-leg cut', 'Modern relaxed drape');
        }
      }
    }

    score += scoreFitAlignment(
      text,
      profile.style_advice?.best_bottom_cuts ?? [],
      profile.preference
    );
  } else if (group === 'Jackets') {
    const isBomber = /\b(bomber|blouson|harrington|flight)\b/.test(titleLower);
    const isCropped = /\b(crop|cropped|short)\b/.test(titleLower);
    const isBlazer = /\b(blazer|suit jacket|tailored)\b/.test(titleLower);
    const isOvershirt = /\b(overshirt|shacket|chore|work jacket|trucker|denim jacket)\b/.test(titleLower);
    const isBeltedOrTrench = /\b(trench|belted|long coat|wrap coat)\b/.test(titleLower);
    const isZipActive = /\b(zip|windrunner|define|track|coach)\b/.test(titleLower);
    const isCardigan = /\bcardigan\b/.test(titleLower);

    if (isWomen) {
      if (soma === 'lean_slim') {
        if (isCropped) setBest(54, 'Cropped jacket', 'Defines the waist cleanly');
        else if (isOvershirt) setBest(46, 'Structured trucker', 'Adds crisp shoulder structure');
        else if (isBlazer) setBest(44, 'Tailored blazer', 'Clean lines frame a lean silhouette');
        else if (isBomber) setBest(40, 'Bomber cut', 'Balanced waist-length proportion');
      } else if (soma === 'curvy_full') {
        if (isBeltedOrTrench) setBest(54, 'Belted silhouette', 'Accentuates the natural waist');
        else if (isBlazer) setBest(48, 'Tailored blazer', 'Open vertical lapel elongates the torso');
        else if (isCardigan) setBest(40, 'Soft layer', 'Smooth drape over curves');
      } else {
        if (isBlazer) setBest(50, 'Tailored blazer', 'Sharp balanced structure');
        else if (isBomber) setBest(46, 'Clean bomber', 'Versatile waist-length fit');
        else if (isOvershirt) setBest(42, 'Structured overshirt', 'Easy everyday layering');
      }
    } else {
      if (soma === 'lean_slim') {
        if (isOvershirt) setBest(54, 'Structured overshirt', 'Adds balanced shoulder presence');
        else if (isBomber) setBest(48, 'Bomber jacket', 'Crisp waist-length framing');
        else if (isBlazer) setBest(42, 'Tailored blazer', 'Sharp structured shoulders');
      } else if (soma === 'athletic_taper') {
        if (isBomber) setBest(54, 'Bomber jacket', 'Highlights shoulders and trims at the waist');
        else if (isZipActive) setBest(48, 'Athletic zip', 'Clean contoured movement');
        else if (isBlazer) setBest(44, 'Tailored blazer', 'Refines your V-taper');
      } else {
        if (isOvershirt) setBest(50, 'Utility overshirt', 'Relaxed straight structure across shoulders');
        else if (isBlazer) setBest(44, 'Structured blazer', 'Crisp tailored line');
        else if (isBomber) setBest(40, 'Classic bomber', 'Clean everyday layering');
      }
    }

    score += scoreFitAlignment(
      text,
      profile.style_advice?.best_top_cuts ?? [],
      profile.preference
    );
  } else {
    // Dresses & Skirts
    const isBiasOrSatin = /\b(bias|satin|silk|slip|draped)\b/.test(titleLower);
    const isWrapOrBelted = /\b(wrap|belted|tie waist|cinched|shirt dress)\b/.test(titleLower);
    const isPleatedOrALine = /\b(pleat|pleated|a-line|skater|tennis|mini skirt)\b/.test(titleLower);
    const isMidi = /\bmidi\b/.test(titleLower);
    const isSleeveless = /\b(sleeveless|strapless|halter|cami|tank)\b/.test(titleLower);
    const isFitted = /\b(fitted|bodycon|ribbed|knit)\b/.test(titleLower);

    if (soma === 'lean_slim') {
      if (isBiasOrSatin) setBest(54, 'Bias-cut drape', 'Skims smoothly and elongates your frame');
      else if (isPleatedOrALine) setBest(50, 'Pleated / A-line', 'Adds clean volume and waist definition');
      else if (isSleeveless && isMidi) setBest(46, 'Sleeveless midi', 'Highlights slim shoulders and length');
      else if (isFitted) setBest(42, 'Fitted knit', 'Follows your natural silhouette');
    } else if (soma === 'curvy_full') {
      if (isWrapOrBelted) setBest(56, 'Wrap / belted waist', 'Cinched waist flatters curves effortlessly');
      else if (isBiasOrSatin) setBest(50, 'Bias-cut satin', 'Fluid drape skims smoothly over hips');
      else if (isPleatedOrALine) setBest(44, 'A-line silhouette', 'Balanced volume from waist down');
      else if (isMidi) setBest(38, 'Midi length', 'Clean elongating line');
    } else {
      if (isWrapOrBelted) setBest(52, 'Belted shirt dress', 'Sharp balanced waist definition');
      else if (isBiasOrSatin) setBest(48, 'Fluid midi', 'Timeless balanced drape');
      else if (isSleeveless) setBest(44, 'Sleeveless cut', 'Clean modern neckline');
      else if (isPleatedOrALine) setBest(40, 'Tailored A-line', 'Versatile everyday movement');
    }
  }

  let tier: StyleMatchTier = 'other';
  let tierRank = 3;
  const fitDelta = score - baseTypeScore;
  if (baseTypeScore >= 52 && fitDelta >= 0) {
    tier = 'top';
    tierRank = 0;
  } else if (baseTypeScore >= 34 && score >= 30) {
    tier = 'great';
    tierRank = 1;
  } else if (score >= 12) {
    tier = 'good';
    tierRank = 2;
  }

  return {
    tier,
    tierRank,
    score,
    label: tier === 'top' || tier === 'great' ? bestTypeLabel : null,
    reason: tier === 'top' || tier === 'great' ? bestReason : null,
  };
}

// Everyday wardrobe staples leaders (shown ahead of sportswear merch/collabs)
const EVERYDAY_CORE_BRANDS = new Set([
  'uniqlo',
  'cotton on',
  'h&m',
  'zara',
  "levi's",
  'everlane',
  'giordano',
  'love, bonito',
  'cos',
  'mango',
  'muji',
  'pull&bear',
]);

const POPULAR_SPORTSWEAR_BRANDS = new Set([
  'nike',
  'adidas',
  'puma',
  'champion',
  'cotton on body',
]);

const TREND_POPULAR_BRANDS = new Set([
  'brandy melville',
  'princess polly',
  'white fox',
  'alo yoga',
  'edikted',
  'stüssy',
  'stussy',
  'fear of god',
  'bape',
  'the tinsel rack',
  'subdued',
  'oh polly',
  'motel rocks',
  'lioness',
  'playdress',
  'beyond the vines',
  'our second nature',
  'true classic',
  'youngla',
  'aelfric eden',
  'represent',
]);

export function getBrandPopularityRank(brandName: string): number {
  const key = brandName.trim().toLowerCase();
  if (EVERYDAY_CORE_BRANDS.has(key)) return 0;
  if (POPULAR_SPORTSWEAR_BRANDS.has(key)) return 1;
  if (TREND_POPULAR_BRANDS.has(key)) return 2;
  return 3;
}

const NOVELTY_OR_NICHE_ITEM_RE =
  /^\s*['+]|\b(kids|child|junior|youth|toddler|baby\s+boy|baby\s+girl|looney tunes|snoopy|peanuts|halloween|trick or treat|christmas|stranger things|pokemon|disney|marvel|sanrio|hello kitty|juicy couture|petronas|f1|formula\s*1|mclaren|bmw|ferrari|mercedes|porsche|motorsport|james hunt|racing|soccer|football|basketball|baseball|nba|nfl|mlb|nhl|celtics|lakers|bulls|warriors|arsenal|liverpool|chelsea|barcelona|real madrid|psg|manchester|stadium home|home jersey|away jersey|jersey|championship rings|anthony edwards|kobe|lebron|kerwin frost|willy chavarria|clot|jennie|pet cali|sacai|lunar new year|chinese dress|future\.puma\.archive|gift set|collab|limited edition|sequin|crochet|lace|lacey|faux fur|faux shearling|jacquard|peplum|bubble-hem|bubble hem|corset|bustier|mesh|metallic|neon|festival|party|sparkle|sparkling|rhinestone|glitter|embellished|frog fastening|fzh|baselayer|base layer|pyjama|pajama|sleepwear|lingerie|bikini|swim|booty|sports bra|bra top|shaper dress|sock|socks|underwear|boxer|brief|pack of|\d+-pack)\b/i;

const STATEMENT_OR_GRAPHIC_RE =
  /\b(graphic|print|printed|all-over|back print|slogan|logo|skull|dragon|tiger|zebra|leopard|camo|camouflage|tie-dye|tie dye|puff-sleeved|puff sleeve|ruffle|frill|asymmetric|cut-out|cutout|one-shoulder|one shoulder|bow-detail|bow detail|studded|beaded|fringe|velvet|feather|patchwork|backless|double waist|ultra low rise|fold over)\b/i;

export function getLogicalCategoryRank(
  product: Pick<Product, 'title' | 'category'>
): number {
  const t = product.title.toLowerCase();
  const group = getCatalogGroupForCategory(product.category);

  // Always push sports jerseys, team/athlete/brand collabs, motorsport, novelty, and party items to the bottom
  if (NOVELTY_OR_NICHE_ITEM_RE.test(product.title)) {
    return 3;
  }

  const isStatement = STATEMENT_OR_GRAPHIC_RE.test(product.title);

  if (group === 'Tops') {
    const isHoodieSweat = /\b(hoodie|sweatshirt|crewneck sweatshirt|pullover|sweater|cardigan|fleece|zip-up|zip up|quarter-zip|half-zip|knitwear)\b/.test(t);
    const isTrackOrSport = /\b(tracktop|track top|training|running|singlet|compression|dry-fit|dri-fit|aeroready)\b/.test(t);
    const isCoreTeePoloTank =
      product.category === 'Tops' &&
      !isHoodieSweat &&
      !isTrackOrSport &&
      !isStatement &&
      /\b(t-shirt|tee|polo|tank|camisole|cami|sleeveless|crop top|baby tee)\b/.test(t);
    const isShirtOrHenley =
      product.category === 'Button-ups' ||
      (!isHoodieSweat && !isTrackOrSport && /\b(shirt|oxford|poplin|linen|henley|blouse|long sleeve|long-sleeve)\b/.test(t));

    if (isCoreTeePoloTank) return 0;
    if (isShirtOrHenley && !isStatement) return 1;
    if (isHoodieSweat || isStatement) return 2;
    return 3;
  }

  if (group === 'Bottoms') {
    const isShorts = product.category === 'Shorts';
    const isLoungeOrActive = /\b(sweatpant|sweatpants|sweat pant|sweat pants|jogger|track pant|track pants|legging|yoga|tight|biker|cycling|fleece|denim pleats|lounge pant|shell pant|fold over)\b/.test(t);
    const isCoreJeanOrPant =
      product.category === 'Trousers' &&
      !isLoungeOrActive &&
      !isStatement &&
      /\b(jean|jeans|denim|baggy|wide-leg|wide leg|straight|chino|chinos|trouser|trousers|smart pant|pleated|linen pant|relaxed pant|pant|pants|slack)\b/.test(t);

    if (isCoreJeanOrPant) return 0;
    if (product.category === 'Trousers' && !isShorts && !isLoungeOrActive) return 1;
    if (isShorts && !isStatement) return 2;
    return 3;
  }

  if (group === 'Jackets') {
    const isCoreJacket =
      !isStatement &&
      /\b(bomber|trucker|denim jacket|utility|work jacket|overshirt|zip jacket|coach|blouson|harrington|twill jacket|cropped jacket|rib jacket|cotton jacket)\b/.test(t) &&
      !/\b(puffer|down|parka|track|windrunner|fleece|fur|shearling)\b/.test(t);
    const isSmartLayer = !isStatement && /\b(blazer|trench|cardigan|coat)\b/.test(t);
    if (isCoreJacket) return 0;
    if (isSmartLayer) return 1;
    return 2;
  }

  // Dresses & Skirts (guard against men's "dress shirts" miscategorized as Dresses)
  if (/\bdress shirts?\b/.test(t)) return 3;
  if (product.category === 'Dresses' && !isStatement) return 0;
  if (product.category === 'Skirts' && !isStatement) return 1;
  return 2;
}

function getCoreStapleScore(product: Pick<Product, 'title' | 'category'>): number {
  const t = product.title.toLowerCase();
  const group = getCatalogGroupForCategory(product.category);
  if (group === 'Tops') {
    if (/\b(crew neck|crewneck|regular fit|slim fit|essential|classic|airism cotton|heavyweight|basic|plain)\b/.test(t) && /\b(t-shirt|tee)\b/.test(t)) return 0;
    if (/\b(pique polo|knit polo|polo shirt|polo)\b/.test(t)) return 1;
    if (/\b(ribbed tank|tank top|sleeveless|cami|camisole|baby tee)\b/.test(t)) return 2;
    return 3;
  }
  if (group === 'Bottoms') {
    if (/\b(baggy jean|straight jean|straight leg jean|501|511|555|wide-leg jean|wide leg jean|relaxed jean)\b/.test(t)) return 0;
    if (/\b(chino|smart pant|pleated trouser|wide leg trouser|straight pant|relaxed pant|linen pant)\b/.test(t)) return 1;
    return 2;
  }
  if (group === 'Jackets') {
    if (/\b(bomber|trucker|denim jacket|overshirt|work jacket|utility jacket|harrington)\b/.test(t)) return 0;
    return 1;
  }
  return 0;
}

function cleanTitleForSort(title: string): string {
  return title
    .replace(/^\[[^\]]*\]\s*/g, '')
    .replace(/^BACKORDER\s+/i, '')
    .replace(/^['"+\-\s]+/, '')
    .trim();
}

function normalizeBaseTitleKey(brandName: string, title: string): string {
  const base = cleanTitleForSort(title)
    .toLowerCase()
    .replace(/\|.*$/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/['"][^'"]*['"]/g, '')
    .replace(/\b(longer length|shorter length|petite|tall|regular length|striped|check|glencheck)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${brandName.toLowerCase()}::${base}`;
}

export function compareByAlphabetical(
  a: { product: Pick<Product, 'title'>; brandName: string },
  b: { product: Pick<Product, 'title'>; brandName: string }
): number {
  const titleCmp = cleanTitleForSort(a.product.title).localeCompare(
    cleanTitleForSort(b.product.title),
    undefined,
    { sensitivity: 'base', numeric: true }
  );
  if (titleCmp !== 0) return titleCmp;
  return a.brandName.localeCompare(b.brandName, undefined, { sensitivity: 'base' });
}

function interleaveByBrand<T extends { brandName: string }>(items: T[]): T[] {
  const byBrand = new Map<string, T[]>();
  const brandOrder: string[] = [];
  for (const item of items) {
    const bKey = item.brandName;
    if (!byBrand.has(bKey)) {
      byBrand.set(bKey, []);
      brandOrder.push(bKey);
    }
    byBrand.get(bKey)!.push(item);
  }
  const result: T[] = [];
  let added = true;
  let round = 0;
  while (added) {
    added = false;
    for (const bKey of brandOrder) {
      const bucket = byBrand.get(bKey)!;
      if (round < bucket.length) {
        result.push(bucket[round]);
        added = true;
      }
    }
    round++;
  }
  return result;
}

export function sortByPopularityThenAlphabetical<
  T extends { product: Product; brandName: string },
>(items: T[]): T[] {
  const sorted = [...items].sort((a, b) => {
    const logicalDiff = getLogicalCategoryRank(a.product) - getLogicalCategoryRank(b.product);
    if (logicalDiff !== 0) return logicalDiff;

    const popDiff = getBrandPopularityRank(a.brandName) - getBrandPopularityRank(b.brandName);
    if (popDiff !== 0) return popDiff;

    const stapleDiff = getCoreStapleScore(a.product) - getCoreStapleScore(b.product);
    if (stapleDiff !== 0) return stapleDiff;

    return compareByAlphabetical(a, b);
  });

  // Deduplicate repeated near-identical variants (e.g. 4x "Baggy Barrel Leg Jeans (Longer Length)")
  // and interleave across brands WITHIN each brand popularity tier so everyday core brands always lead.
  const primary: T[] = [];
  const duplicates: T[] = [];
  const seenKeys = new Set<string>();

  for (const item of sorted) {
    const key = normalizeBaseTitleKey(item.brandName, item.product.title);
    if (seenKeys.has(key)) {
      duplicates.push(item);
    } else {
      seenKeys.add(key);
      primary.push(item);
    }
  }

  const interleavedRank0: T[] = [];
  for (const tier of [0, 1, 2, 3]) {
    const tierItems = primary.filter(
      (item) =>
        getLogicalCategoryRank(item.product) === 0 &&
        getBrandPopularityRank(item.brandName) === tier
    );
    interleavedRank0.push(...interleaveByBrand(tierItems));
  }

  const rest = primary.filter((item) => getLogicalCategoryRank(item.product) !== 0);

  return [...interleavedRank0, ...rest, ...duplicates];
}

export function sortByStyleThenAlphabetical<
  T extends { product: Product; brandName: string; styleScore: ProductStyleScore },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.styleScore.tierRank !== b.styleScore.tierRank) {
      return a.styleScore.tierRank - b.styleScore.tierRank;
    }
    const popDiff = getBrandPopularityRank(a.brandName) - getBrandPopularityRank(b.brandName);
    if (popDiff !== 0) return popDiff;
    const logicalDiff = getLogicalCategoryRank(a.product) - getLogicalCategoryRank(b.product);
    if (logicalDiff !== 0) return logicalDiff;
    return compareByAlphabetical(a, b);
  });
}
