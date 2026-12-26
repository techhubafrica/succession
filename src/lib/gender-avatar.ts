import type { PersonSex } from "./types";

/** Verified built-in male portraits (all 8 confirmed male photos in /public/portraits/). */
export const MALE_PORTRAITS = [
  "/portraits/selorm.jpg",
  "/portraits/kwame.jpg",
  "/portraits/nana.jpg",
  "/portraits/kofi.jpg",
  "/portraits/yaw.jpg",
  "/portraits/kojo.jpg",
  "/portraits/james.jpg",
  "/portraits/peter.jpg",
] as const;

/** Verified built-in female portraits (all 9 confirmed female photos in /public/portraits/). */
export const FEMALE_PORTRAITS = [
  "/portraits/akosua.jpg",
  "/portraits/efua.jpg",
  "/portraits/ama.jpg",
  "/portraits/abena.jpg",
  "/portraits/adwoa.jpg",
  "/portraits/esi.jpg",
  "/portraits/yaa.jpg",
  "/portraits/amina.jpg",
  "/portraits/fatuma.jpg",
] as const;

/** Exact named portraits for seed demo profiles (gender-verified). */
const EXACT_PORTRAITS: Record<string, { src: string; sex: PersonSex }> = {
  "selorm adepa": { src: "/portraits/selorm.jpg", sex: "male" },
  "akosua mensah": { src: "/portraits/akosua.jpg", sex: "female" },
  "kwame boateng": { src: "/portraits/kwame.jpg", sex: "male" },
  "efua sarpong": { src: "/portraits/efua.jpg", sex: "female" },
  "nana adjei": { src: "/portraits/nana.jpg", sex: "male" },
  "ama darko": { src: "/portraits/ama.jpg", sex: "female" },
  "abena owusu": { src: "/portraits/abena.jpg", sex: "female" },
  "kofi asante": { src: "/portraits/kofi.jpg", sex: "male" },
  "yaw mensah": { src: "/portraits/yaw.jpg", sex: "male" },
  "adwoa nyarko": { src: "/portraits/adwoa.jpg", sex: "female" },
  "kojo annan": { src: "/portraits/kojo.jpg", sex: "male" },
  "esi quaye": { src: "/portraits/esi.jpg", sex: "female" },
  "maame serwaa": { src: "/portraits/yaa.jpg", sex: "female" },
  "james otieno": { src: "/portraits/james.jpg", sex: "male" },
  "amina hassan": { src: "/portraits/amina.jpg", sex: "female" },
  "peter mwangi": { src: "/portraits/peter.jpg", sex: "male" },
  "fatuma ali": { src: "/portraits/fatuma.jpg", sex: "female" },
};

const MALE_TITLES = new Set(["mr", "mister", "sir", "bro", "brother", "alhaji", "mallam", "sheikh"]);
const FEMALE_TITLES = new Set(["mrs", "ms", "miss", "madam", "maam", "lady", "sis", "sister", "hajia", "hajiya", "mama"]);
const NEUTRAL_TITLES = new Set(["dr", "prof", "professor", "rev", "reverend", "hon", "honourable", "pastor", "engr", "chief", "nana", "togbe", "nii", "naa", "alh", "capt", "col", "gen"]);

/** Curated male given names (Ghanaian, West/East/Southern African, English, Christian, Islamic). */
const MALE_NAMES = new Set([
  // Ghanaian & West African male names
  "kwame", "kofi", "kwaku", "kwesi", "kwasi", "kwabena", "kobby", "kobina", "kweku", "yaw", "yawo", "kojo", "kodwo", "kujo",
  "fiifi", "ebo", "ato", "papa", "kwadwo", "obeng", "osei", "mensah", "selorm", "edem", "mawuli", "eyram", "kafui", "senyo", "elorm",
  "komla", "koku", "kokou", "kodzo", "yaovi", "kossi", "kwamena", "nana-kwame", "nii", "nii-lante", "tetteh", "tettey", "nii-armah",
  "chinedu", "emeka", "chukwudi", "chukwuemeka", "ifeanyi", "obinna", "ikechukwu", "kelechi", "nnamdi", "chidi", "chijioke", "uzoma",
  "tunde", "babatunde", "segun", "olumide", "adebayo", "adewale", "femi", "kunle", "kayode", "damilola", "ayodeji", "bolaji", "gbenga", "jide", "kemi", "lanre", "olalekan", "olasunkanmi", "rotini", "shola", "wale", "yemi", "taiwo", "kehinde",
  "juma", "kamau", "mwangi", "otieno", "ochieng", "omondi", "kipchoge", "kiptoo", "mutua", "njoroge", "kariuki", "baraka", "hamisi", "bakari", "chidi", "darius", "sipho", "thabo", "bongani", "mandla", "lungelo", "tendai", "tatenda", "tafadzwa", "kudzai",
  // Islamic / Arabic male names
  "ibrahim", "ibrahima", "mohammed", "mohammad", "muhammad", "muhammed", "ahmed", "ahmad", "yusuf", "youssouf", "musa", "moussa",
  "abdul", "abdullah", "abdullahi", "abdulrahman", "abdulai", "abubakar", "abu", "adam", "adamu", "ali", "aliyu", "aminu", "bashir",
  "bilal", "dauda", "farouk", "faruk", "faisal", "hamza", "haruna", "hassan", "hussein", "idris", "idriss", "imran", "isa", "ishaq",
  "ismail", "issah", "issaka", "jibril", "kabir", "kamal", "karim", "khalid", "latif", "lukman", "mahmud", "mahmoud", "malik",
  "mansur", "mustapha", "mustafa", "nasir", "nuhu", "omar", "osman", "rashid", "rasheed", "sadiq", "saeed", "said", "salifu",
  "salim", "salisu", "sani", "shuaibu", "sule", "suleiman", "sulemana", "tariq", "umar", "usman", "wahab", "yakubu", "zakari", "zakaria",
  // Common international / English / Christian male names
  "aaron", "abel", "abraham", "adrian", "alan", "albert", "alec", "alexander", "alfred", "allan", "allen", "alvin", "amos",
  "andrew", "anthony", "arnold", "arthur", "augustine", "austin", "barry", "ben", "benedict", "benjamin", "bernard", "bill", "billy",
  "bismark", "bismarck", "bob", "bobby", "brad", "bradley", "brandon", "brian", "bright", "bruce", "bryan", "caleb", "calvin",
  "cameron", "carl", "carlos", "cecil", "cedric", "charles", "charlie", "christian", "christopher", "chris", "clarence", "clark",
  "claude", "clement", "clifford", "clinton", "colin", "collins", "conrad", "cornelius", "craig", "curtis", "cyril", "dale",
  "damian", "dan", "daniel", "danny", "darren", "dave", "david", "dean", "denis", "dennis", "derek", "derrick", "desmond", "dickson",
  "dominic", "donald", "douglas", "duncan", "earl", "ebenezer", "eddie", "edgar", "edmund", "edward", "edwin", "elijah", "elliot",
  "ellis", "elvis", "emmanuel", "enoch", "eric", "ernest", "eugene", "evans", "evan", "ezekiel", "felix", "ferdinand", "festus",
  "foster", "francis", "frank", "franklin", "fred", "frederick", "fredrick", "gabriel", "garry", "gary", "gavin", "geoffrey",
  "george", "gerald", "gideon", "gilbert", "glen", "glenn", "godfred", "godfrey", "godwin", "gordon", "graham", "grant", "greg",
  "gregory", "guy", "harold", "harrison", "harry", "harvey", "hector", "henry", "herbert", "herman", "howard", "hugh", "humphrey",
  "ian", "ignatius", "isaac", "isaiah", "ivan", "jack", "jackson", "jacob", "james", "jared", "jason", "jasper", "jeff", "jeffery",
  "jeffrey", "jeremiah", "jeremy", "jerome", "jerry", "jesse", "jim", "jimmy", "joe", "joel", "john", "johnny", "jonah", "jonas",
  "jonathan", "joseph", "josh", "joshua", "josiah", "jude", "julian", "julius", "justice", "justin", "keith", "kelvin", "ken",
  "kennedy", "kenneth", "kevin", "kingsley", "kirk", "kurt", "kyle", "lambert", "lance", "larry", "lawrence", "lazarus", "leo",
  "leon", "leonard", "leslie", "lester", "lewis", "liam", "lionel", "lloyd", "logan", "louis", "lucas", "luke", "luther",
  "malcolm", "manuel", "marcus", "mario", "mark", "marshall", "martin", "marvin", "mason", "matthew", "maurice", "max", "maxwell",
  "melvin", "michael", "micheal", "mick", "mike", "miles", "milton", "mitchell", "morris", "moses", "nathan", "nathaniel", "neil",
  "nelson", "neville", "nicholas", "nick", "nicolas", "nigel", "noah", "noel", "nolan", "norman", "oliver", "oscar", "owen",
  "pascal", "patrick", "paul", "percy", "peter", "philemon", "philip", "phillip", "pierre", "prince", "prosper", "quentin", "ralph",
  "randall", "randy", "raphael", "ray", "raymond", "reginald", "reuben", "rex", "richard", "richmond", "rick", "ricky", "robert",
  "robin", "rodney", "roger", "roland", "roman", "ron", "ronald", "ross", "roy", "ruben", "rudolph", "rufus", "russell", "ryan",
  "sam", "samson", "samuel", "scott", "sean", "sebastian", "seth", "shadrach", "shane", "shaun", "shawn", "silas", "simeon", "simon",
  "solomon", "spencer", "stanley", "stephen", "steve", "steven", "stewart", "stuart", "sylvester", "ted", "terence", "terry",
  "theodore", "theophilus", "thomas", "tim", "timothy", "titus", "tobias", "toby", "todd", "tom", "tommy", "tony", "travis", "trevor",
  "troy", "tyler", "uche", "valentine", "vernon", "victor", "vincent", "wallace", "walter", "warren", "wayne", "wesley", "wilfred",
  "william", "willie", "wilson", "winston", "zachariah", "zachary",
]);

/** Curated female given names (Ghanaian, West/East/Southern African, English, Christian, Islamic). */
const FEMALE_NAMES = new Set([
  // Ghanaian & West African female names
  "ama", "abena", "akosua", "adwoa", "adjoa", "afia", "afua", "akua", "yaa", "efua", "efia", "esi", "maame", "mansa", "araba",
  "aba", "afi", "aku", "akweley", "akuoko", "serwaa", "serwah", "adoma", "adepa", "naa", "korkor", "dede", "kai", "odoley",
  "dzifa", "eyram", "enyo", "enyonam", "sedinam", "yayra", "kekeli", "selina", "mawusi", "emefa", "etornam", "afiba", "akofa",
  "ngozi", "chidinma", "chinyere", "chioma", "ada", "adaeze", "amaka", "ijeoma", "nneka", "uchechi", "chinwe", "ebere", "ifeoma", "nkechi", "oluchi", "onyinye", "uche",
  "funke", "folake", "bola", "bukola", "tolu", "temi", "temitope", "yewande", "yetunde", "ronke", "sade", "seyi", "titilayo", "tobi", "toyin", "kemi", "bimpe", "bisi", "bunmi", "damilola", "dayo", "dupe", "folashade", "gbemisola", "jumoke", "lola", "modupe", "mojisola", "nike", "nikechi", "omolara", "omolola", "peju", "remilekun", "shade", "simi", "titi",
  "wanjiku", "akinyi", "njeri", "nyambura", "wambui", "muthoni", "wangari", "adhiambo", "awuor", "atieno", "chebet", "chepkoech", "zawadi", "neema", "rehema", "asha", "pendo", "upendo", "thandiwe", "nomvula", "lerato", "naledi", "boitumelo", "rutendo", "rumbidzai", "nyasha", "chipo",
  // Islamic / Arabic female names
  "amina", "aminah", "aminata", "fatuma", "fatima", "fatimah", "fatimata", "zainab", "zaynab", "zakia", "mariam", "mariama", "maryam",
  "halima", "halimah", "hafsa", "hafsat", "khadija", "khadijah", "aisha", "aishah", "ayesha", "ayisha", "hadiza", "hadija", "rashida",
  "rasheedat", "rahma", "rahmat", "rahmatu", "safiya", "safiyah", "samira", "salma", "salima", "shakira", "sumaya", "sumayya",
  "habiba", "habibah", "jamila", "jamilah", "karima", "latifa", "latifah", "leila", "layla", "lubna", "munira", "nadia", "naima",
  "nafisa", "nafisat", "nasira", "nura", "nuratu", "ramatu", "rukaya", "ruqayya", "saadiya", "saadatu", "sadiya", "sakina", "sakinah",
  "salamatu", "sanatu", "shamsiya", "suwaiba", "talatu", "yasmin", "yasmine", "zahra", "zainabu", "zuleiha", "zuwera",
  // Common international / English / Christian female names
  "abigail", "ada", "adelaide", "adele", "adriana", "agatha", "agnes", "aileen", "alberta", "alexandra", "alexis", "alice", "alicia",
  "alison", "allison", "alma", "amanda", "amber", "amelia", "amy", "anastasia", "andrea", "angela", "angelica", "angelina", "anita",
  "ann", "anna", "annabel", "annabelle", "anne", "annette", "annie", "antoinette", "april", "ariana", "ariel", "arlene", "ashley",
  "astrid", "audrey", "augustina", "aurora", "ava", "barbara", "beatrice", "becky", "belinda", "bella", "bernadette", "bernice",
  "bertha", "bessie", "beth", "bethany", "betsy", "betty", "beverly", "bianca", "blanche", "blessing", "bonnie", "brenda", "bridget",
  "brittany", "brooke", "camila", "camille", "candace", "candice", "cara", "carla", "carmen", "carol", "carolina", "caroline",
  "carolyn", "carrie", "cassandra", "catherine", "cathy", "cecilia", "celeste", "celia", "celina", "celine", "charity", "charlene",
  "charlotte", "cheryl", "chloe", "christabel", "christiana", "christina", "christine", "cindy", "claire", "clara", "clarice",
  "clarissa", "claudia", "clementine", "colleen", "comfort", "constance", "cora", "cordelia", "cornelia", "courtney", "crystal",
  "cynthia", "daisy", "dana", "daniela", "daniella", "danielle", "daphne", "darlene", "dawn", "debbie", "deborah", "debra", "delia",
  "delilah", "denise", "diana", "diane", "dianne", "dina", "dinah", "dolores", "donna", "dora", "dorcas", "doreen", "doris",
  "dorothy", "edith", "edna", "eileen", "elaine", "eleanor", "elena", "elisa", "elisabeth", "elise", "eliza", "elizabeth", "ella",
  "ellen", "elsie", "elspeth", "emelia", "emilia", "emily", "emma", "emmanuela", "emmanuella", "enid", "erica", "erika", "erin",
  "esther", "ethel", "eugenia", "eunice", "eva", "evangeline", "eve", "evelyn", "faith", "fanny", "faye", "felicia", "felicity",
  "fiona", "flora", "florence", "frances", "francisca", "freda", "frida", "frieda", "gabriela", "gabriella", "gabrielle", "gail",
  "gemma", "genevieve", "georgia", "georgina", "geraldine", "gertrude", "gifty", "gillian", "gina", "gladys", "glenda", "gloria",
  "grace", "gracie", "greta", "gretchen", "gwen", "gwendolyn", "hailey", "haley", "hannah", "harriet", "hazel", "heather", "heidi",
  "helen", "helena", "helene", "henrietta", "hilda", "hilary", "hillary", "holly", "hope", "ida", "imogen", "ina", "inez", "ingrid",
  "irene", "iris", "irma", "isabel", "isabela", "isabella", "isabelle", "ivy", "jackie", "jacqueline", "jade", "jan", "jana", "jane",
  "janet", "janice", "janine", "jasmine", "jean", "jeanette", "jeanne", "jeannette", "jenna", "jennifer", "jenny", "jessica",
  "jessie", "jill", "jillian", "jo", "joan", "joann", "joanna", "joanne", "jocelyn", "jodi", "jodie", "jody", "johanna", "jolene",
  "josephine", "josie", "joy", "joyce", "juanita", "judith", "judy", "julia", "juliana", "julianna", "julianne", "julie", "juliet",
  "juliette", "june", "justina", "justine", "karen", "karin", "karina", "karla", "kate", "katelyn", "katherine", "kathleen",
  "kathryn", "kathy", "katie", "katrina", "kay", "kayla", "kayleigh", "keisha", "kelly", "kelsey", "kendra", "kerry", "kim",
  "kimberly", "kirsten", "krista", "kristen", "kristin", "kristina", "kristine", "kristy", "krystal", "kylie", "lana", "lara",
  "larissa", "laura", "lauren", "laurie", "laverne", "leah", "leann", "leanna", "leanne", "leila", "lena", "leona", "lesley",
  "leticia", "letitia", "lidia", "lila", "lilian", "liliana", "lillian", "lillie", "lilly", "lily", "lina", "linda", "lindsay",
  "lindsey", "lisa", "liz", "liza", "lizzie", "lois", "lola", "lorena", "loretta", "lori", "lorna", "lorraine", "louisa", "louise",
  "lucia", "lucile", "lucille", "lucinda", "lucy", "lydia", "lynn", "lynne", "mabel", "madeline", "madelyn", "madison", "mae",
  "magdalena", "magdalene", "maggie", "maisie", "mallory", "mandy", "marcella", "marcia", "margaret", "margarita", "margery",
  "margie", "margo", "margot", "marguerite", "maria", "mariah", "marian", "mariana", "marianne", "marie", "marilyn", "marina",
  "marion", "marisa", "marissa", "marjorie", "marlene", "marsha", "martha", "martina", "mary", "maryann", "matilda", "maud", "maude",
  "maureen", "mavis", "maxine", "may", "maya", "megan", "meghan", "melanie", "melinda", "melissa", "melody", "mercedes", "mercy",
  "meredith", "mia", "michaela", "michele", "michelle", "mildred", "millicent", "millie", "mina", "mindy", "minnie", "miranda",
  "miriam", "misty", "molly", "mona", "monica", "monique", "morgan", "muriel", "myra", "myrtle", "nadine", "nancy", "naomi",
  "natalia", "natalie", "natasha", "nell", "nellie", "nettie", "nicole", "nina", "noelle", "noemi", "nola", "nora", "norah",
  "noreen", "norma", "octavia", "odette", "olga", "olive", "olivia", "opal", "ophelia", "paige", "pam", "pamela", "patience",
  "patricia", "patsy", "patti", "patty", "paula", "paulette", "paulina", "pauline", "peace", "pearl", "peggy", "penelope", "penny",
  "perpetual", "petra", "philomena", "phoebe", "phyllis", "polly", "portia", "precious", "priscilla", "prudence", "rachel",
  "rachael", "raquel", "rebecca", "rebekah", "regina", "renee", "rhoda", "rhonda", "rita", "roberta", "robyn", "rochelle", "rosa",
  "rosalie", "rosalind", "rosalyn", "rosanna", "rose", "rosella", "rosemarie", "rosemary", "rosie", "rosina", "rowena", "roxanne",
  "ruby", "ruth", "sabina", "sabine", "sabrina", "sadie", "sally", "samantha", "sandra", "sandy", "sara", "sarah", "savannah",
  "scarlett", "selena", "selina", "serena", "shannon", "shari", "sharon", "shauna", "shawna", "sheena", "sheila", "shelby",
  "shelia", "shelley", "shelly", "sheri", "sherri", "sherrie", "sherry", "sheryl", "shirley", "sibyl", "sierra", "silvia",
  "simone", "siobhan", "sofia", "sonia", "sonja", "sonya", "sophia", "sophie", "stacey", "staci", "stacie", "stacy", "stella",
  "stephanie", "sue", "summer", "susan", "susana", "susanna", "susannah", "susanne", "suzanne", "suzette", "sybil", "sylvia",
  "tabitha", "tamara", "tami", "tammy", "tania", "tanya", "tara", "tatiana", "teresa", "teri", "terri", "terrie", "tess", "tessa",
  "thelma", "theresa", "therese", "tiffany", "tina", "toni", "tonya", "tracey", "traci", "tracie", "tracy", "tricia", "trina",
  "trinity", "trisha", "trudy", "una", "ursula", "valeria", "valerie", "vanessa", "velma", "vera", "verna", "veronica", "vicki",
  "vickie", "vicky", "victoria", "vida", "viola", "violet", "virginia", "vivian", "vivien", "vivienne", "wanda", "wendy", "whitney",
  "wilhelmina", "willa", "wilma", "winifred", "winnie", "yasmin", "yolanda", "yvette", "yvonne", "zara", "zelda", "zoe", "zoey",
]);

function nameSeed(value: string): number {
  let n = 2166136261;
  for (const ch of value || "A") n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

/**
 * Infers likely gender ("male" | "female") from honorifics or given name(s).
 * Returns undefined for genuinely unisex or unrecognized names so we never
 * guess the wrong gender's photo.
 */
export function inferSexFromName(rawName: string): PersonSex | undefined {
  const cleaned = rawName
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!cleaned) return undefined;

  if (EXACT_PORTRAITS[cleaned]) return EXACT_PORTRAITS[cleaned].sex;

  const tokens = cleaned
    .replace(/[.,()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return undefined;

  // 1. Check explicit honorific / title prefix first
  const firstToken = tokens[0];
  if (MALE_TITLES.has(firstToken)) return "male";
  if (FEMALE_TITLES.has(firstToken)) return "female";

  // 2. Inspect given name tokens (skip neutral titles like Dr./Prof./Nana, check first + middle name before surname)
  const givenCandidates: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (i === 0 && NEUTRAL_TITLES.has(tok)) continue;
    // Skip surname (last token) when there are 2+ non-title tokens, unless no earlier token matched
    if (i < tokens.length - 1 || givenCandidates.length === 0) {
      givenCandidates.push(tok);
      if (tok.includes("-")) {
        for (const sub of tok.split("-").filter(Boolean)) {
          givenCandidates.push(sub);
        }
      }
    }
    if (givenCandidates.length >= 4) break;
  }

  for (const candidate of givenCandidates) {
    if (candidate.length < 2) continue;
    const isMale = MALE_NAMES.has(candidate);
    const isFemale = FEMALE_NAMES.has(candidate);
    if (isMale && !isFemale) return "male";
    if (isFemale && !isMale) return "female";
  }

  return undefined;
}

/**
 * Resolves effective gender: explicit gender ALWAYS wins over name inference.
 */
export function resolveEffectiveSex(name: string, explicitSex?: PersonSex): PersonSex | undefined {
  if (explicitSex === "male" || explicitSex === "female") return explicitSex;
  return inferSexFromName(name);
}

/**
 * Returns a strictly gender-matched built-in portrait path:
 * - "male" -> strictly MALE_PORTRAITS
 * - "female" -> strictly FEMALE_PORTRAITS
 * - unknown/unisex with no explicit sex -> undefined (renders clean neutral initials avatar instead of guessing!)
 */
export function defaultPortraitFor(name: string, explicitSex?: PersonSex): string | undefined {
  const key = name.trim().toLowerCase();
  const effectiveSex = resolveEffectiveSex(name, explicitSex);

  if (effectiveSex === "male") {
    const exact = EXACT_PORTRAITS[key];
    if (exact && exact.sex === "male") return exact.src;
    return MALE_PORTRAITS[nameSeed(key || "male") % MALE_PORTRAITS.length];
  }

  if (effectiveSex === "female") {
    const exact = EXACT_PORTRAITS[key];
    if (exact && exact.sex === "female") return exact.src;
    return FEMALE_PORTRAITS[nameSeed(key || "female") % FEMALE_PORTRAITS.length];
  }

  return undefined;
}
