// Growth-form assignment for species in nwpl_plants.json.
//
// Neither the NWPL list nor biopod_master.json carries a growth-habit field
// (master's `growth_form` is null; NWPL has no family either), so forms are
// assigned by GENUS, with common-name keywords as a fallback for genera not
// listed here. Free-floating aquatics get their own "aquatic" form. Genera
// deliberately left unmapped (rooted submerged / floating-leaved aquatics,
// clubmosses, glassworts, pitcher plants) use the "default" form.
// SPECIES_OVERRIDES is checked first, for species that differ from their genus.
//
// FUTURE: flower colour and plant height should come from trait data (e.g. the
// TRY plant trait database: flower colour, plant height vegetative) per
// species. Until then every flower head uses one neutral palette and height
// comes from the growth form (PLANT_CONFIG in buildPlants.js), so neither
// claims to be botanically accurate.

export const GROWTH_FORMS = ["graminoid", "forb", "shrub", "vine", "aquatic", "default"]

// Species whose habit differs from the rest of their genus.
export const SPECIES_OVERRIDES = {
  "Rubus dalibarda":         "forb",   // dewdrop: low herbaceous, not a bramble
  "Rubus arcticus":          "forb",   // arctic bramble, herbaceous
  "Rubus chamaemorus":       "forb",   // cloudberry, herbaceous
  "Rubus pubescens":         "forb",   // dwarf red raspberry, herbaceous runners
  "Rubus hispidus":          "vine",   // bristly dewberry, trailing
  "Rubus hispidoides":       "vine",   // bog dewberry, trailing
  "Toxicodendron radicans":  "vine",   // eastern poison ivy, climbing
  "Vaccinium macrocarpon":   "vine",   // large cranberry, trailing
  "Vaccinium oxycoccos":     "vine",   // small cranberry, trailing
  "Gaultheria hispidula":    "vine",   // creeping-snowberry
  "Hypericum densiflorum":   "shrub",  // bushy St. John's-wort
  "Hypericum kalmianum":     "shrub",  // Kalm's St. John's-wort
}

// Free-floating aquatics: they live on/in open water, not in planter cups.
export const UNSUITED_FOR_CUPS = new Set(["aquatic"])

const words = s => s.trim().split(/\s+/)

const GENERA = {
  // Free-floating aquatics (duckweeds, bladderworts, floating ferns …)
  aquatic: words(`
  Azolla Ceratophyllum Eichhornia Hydrocharis Landoltia Lemna Limnobium Pistia Salvinia
  Spirodela Utricularia Wolffia Wolffiella
  `),
  // Poaceae, Cyperaceae, Juncaceae + other grass-like / strap-leaved plants
  graminoid: words(`
  Acorus Agrostis Alopecurus Amphicarpum Andropogon Anthoxanthum Arthraxon Arundinaria
  Beckmannia Briza Bromus Butomus Calamagrostis Calamovilfa Carex Catabrosa Chasmanthium
  Cinna Cladium Coix Coleataenia Crypsis Ctenium Cynosurus Cyperus Danthonia Deschampsia
  Dichanthelium Dinebra Diplachne Distichlis Dulichium Echinochloa Eleocharis Elymus
  Equisetum Eragrostis Eriocaulon Eriochloa Eriophorum Festuca Fimbristylis Fuirena
  Glyceria Graphephorum Hordeum Iris Isoetes Juncus Kyllinga Lachnagrostis Leersia
  Leptochloa Lilaeopsis Lipocarpha Littorella Luzula Microstegium Muhlenbergia Panicum
  Paspalum Phalaris Phleum Phragmites Poa Polypogon Puccinellia Rhynchospora Saccharum
  Sacciolepis Scheuchzeria Schizachyrium Schizaea Schoenoplectus Scirpoides Scirpus
  Scleria Scolochloa Setaria Sisyrinchium Sparganium Spartina Sphenopholis Sporobolus
  Subularia Thinopyrum Tofieldia Torreyochloa Triantha Trichophorum Triglochin Tripsacum
  Trisetum Typha Urochloa Vahlodea Vallisneria Xyris Zizania Zostera
  `),
  // Woody shrubs and small trees (willows, alders, dogwoods, ericads …)
  shrub: words(`
  Agarista Alnus Amelanchier Amorpha Andromeda Arctous Aronia Asimina Baccharis Calluna
  Cephalanthus Chamaedaphne Chionanthus Clethra Cornus Crataegus Dasiphora Decodon Dirca
  Empetrum Eubotrys Euonymus Frangula Gaultheria Gaylussacia Hydrangea Ilex Itea Iva
  Kalmia Leucothoe Lindera Loiseleuria Lonicera Lyonia Morella Myrica Nemopanthus
  Oplopanax Physocarpus Rhamnus Rhododendron Ribes Rosa Rubus Salix Sambucus Spiraea
  Staphylea Styrax Symplocos Tamarix Toxicodendron Vaccinium Viburnum Xanthorhiza
  `),
  // Climbers, twiners and trailers
  vine: words(`
  Ampelopsis Amphicarpaea Apios Calystegia Campsis Cardiospermum Clematis Cynanchum
  Decumaria Dichondra Dioscorea Echinocystis Fallopia Galactia Ipomoea Isotrema Lathyrus
  Linnaea Lygodium Menispermum Mikania Sicyos Smilax Strophostyles Vigna Vitis Wisteria
  `),
  // Herbaceous broadleaf plants, incl. ferns and orchids (rosette reads well)
  forb: words(`
  Aconitum Adoxa Aegopodium Agalinis Agrimonia Aletris Alisma Althaea Amaranthus Ambrosia
  Amianthium Ammannia Amsonia Androsace Anemone Angelica Anoda Anticlea Aplectrum Apocynum
  Arabis Aralia Arctanthemum Arenaria Arethusa Arisaema Arnica Arnoglossum Artemisia
  Asclepias Astragalus Athyrium Atriplex Bacopa Barbarea Bartonia Bassia Berula Bidens
  Bistorta Boehmeria Boltonia Botrychium Buchnera Cakile Calla Calopogon Caltha Calypso
  Camassia Campanula Campanulastrum Canadanthus Canna Cardamine Castilleja Centaurium
  Centromadia Chaerophyllum Chamaenerion Chelone Chenopodium Chrysosplenium Cicuta Circaea
  Cirsium Claytonia Clinopodium Clintonia Coeloglossum Collinsonia Comarum Commelina
  Conioselinum Conium Conoclinium Coptidium Coptis Corallorhiza Coreopsis Cosmos Cotula
  Crassula Crepis Cryptotaenia Cyclachaena Cypripedium Cyrtorhyncha Cystopteris Dalea
  Deparia Desmodium Dieteria Diodia Diplazium Doellingeria Drosera Dryopteris Echinodorus
  Eclipta Ellisia Enemion Epilobium Epipactis Erigeron Eryngium Euchiton Eupatorium
  Euphorbia Euphrasia Eurybia Euthamia Eutrochium Fatoua Ficaria Filipendula Flaveria
  Floerkea Galium Gentiana Gentianella Gentianopsis Geocaulon Geum Glossostigma Gnaphalium
  Gratiola Halenia Hammarbya Hedysarum Helanthium Helenium Helianthus Heliotropium
  Helonias Helosciadium Heracleum Heteranthera Hibiscus Hippuris Hydrocotyle Hydrophyllum
  Hypericum Hypoxis Iliamna Impatiens Iodanthus Isotria Justicia Kickxia Kosteletzkya
  Lachnanthes Lactuca Laportea Lasthenia Lepidium Lespedeza Leucospora Liatris Ligusticum
  Lilium Limonium Limosella Lindernia Linum Liparis Lobelia Lomatogonium Ludwigia Lycopus
  Lysimachia Lythrum Maianthemum Malaxis Matteuccia Mentha Menyanthes Mertensia
  Micranthemum Micranthes Mimulus Mitella Mollugo Moneses Montia Myosotis Myosoton
  Myosurus Nabalus Napaea Nasturtium Navarretia Neottia Oclemena Oenanthe Oenothera
  Oldenlandia Onoclea Ophioglossum Orontium Orthilia Orthocarpus Osmunda Osmundastrum
  Oxypolis Oxyria Packera Parathelypteris Parnassia Pedicularis Peltandra Penstemon
  Penthorum Perilla Persicaria Petasites Peucedanum Phlox Phyla Phyllanthus Physalis
  Physostegia Phytolacca Pilea Pinguicula Piperia Plagiobothrys Plantago Platanthera
  Pluchea Pogonia Polemonium Polygala Polygonum Pontederia Potentilla Poterium Primula
  Proboscidea Prunella Pseudognaphalium Ptilimnium Pycnanthemum Pyrola Ranunculus Rhexia
  Rhinanthus Rorippa Rotala Rudbeckia Ruellia Rumex Sabatia Sagina Sagittaria Salvia
  Samolus Sanguisorba Sanicula Saururus Saxifraga Sceptridium Schenkia Scilla Sclerolepis
  Scutellaria Senecio Senna Sesbania Sesuvium Sidalcea Silene Silphium Sium Solanum
  Solidago Spergularia Spiranthes Stachys Stellaria Stenanthium Streptopus Suaeda
  Succisella Symphyotrichum Symplocarpus Taraxacum Tephroseris Teucrium Thalictrum
  Thelypteris Trientalis Trillium Triosteum Tripleurospermum Trollius Urtica Valeriana
  Valerianella Veratrum Verbena Verbesina Vernonia Veronica Veronicastrum Viola Woodwardia
  Xanthium Zizia
  `),
}

const BY_GENUS = new Map()
for (const [form, genera] of Object.entries(GENERA))
  for (const g of genera) BY_GENUS.set(g, form)

// Fallback for genera not in the table above, matched against the common name.
const KEYWORDS = [
  [/\b(grass|sedge|rush|bulrush|cattail|reed|spikerush|cotton-?grass|bur-?reed)\b/i, "graminoid"],
  [/\b(willow|alder|dogwood|birch|maple|ash|oak|holly|blueberry|azalea|viburnum|shrub|bush)\b/i, "shrub"],
  [/\b(vine|grape|creeper|bindweed|morning-?glory|greenbrier|bittersweet)\b/i, "vine"],
]

export function growthFormFor(plant) {
  if (!plant) return "default"
  const override = SPECIES_OVERRIDES[plant.scientific_name]
  if (override) return override
  const genus = plant.scientific_name.split(" ")[0]
  const byGenus = BY_GENUS.get(genus)
  if (byGenus) return byGenus
  for (const [re, form] of KEYWORDS) if (re.test(plant.common_name || "")) return form
  return "default"
}
