import type { Sector } from "./types";

type Row = [slug: string, name: string, group: string, pack: string, keywords: string, blurb: string, pains: string];

const ROWS: Row[] = [
  ["banking", "Commercial banking", "Finance & Insurance", "banking", "bank,vault,teller,branch,finance", "Branches, tellers and a licence to lose if a key manager walks.", "Drawer handoff|AML gaps|Single-branch dependency"],
  ["microfinance", "Microfinance", "Finance & Insurance", "banking", "microfinance,sacco,credit", "Small branches, large books, and officers who hold the whole relationship.", "Officer dependency|Field coverage|Portfolio handover"],
  ["credit-union", "Credit unions", "Finance & Insurance", "banking", "credit union,cooperative bank", "Member-owned finance with elected oversight and lean teams.", "Volunteer boards|Member trust|Key-person risk"],
  ["insurance", "Insurance", "Finance & Insurance", "banking", "insurance,underwriting,claims", "Underwriting knowledge that lives in a few heads.", "Claims continuity|Licence conditions|Actuarial bench"],
  ["fintech", "Fintech", "Finance & Insurance", "corporate", "fintech,payments,mobile money", "Product speed with regulatory duty.", "Founder risk|Control functions|On-call cover"],
  ["pensions", "Pensions", "Finance & Insurance", "banking", "pension,retirement fund", "Long promises that need a long bench.", "Fiduciary continuity|Trustee succession"],
  ["early-years", "Early childhood", "Education", "schools", "nursery,preschool,early years", "Tiny teams where one absence empties a classroom.", "Ratio cover|Safeguarding|Key person"],
  ["schools", "Primary & secondary", "Education", "schools", "school,k-12,teacher,campus", "Term-end, substitutes and a principal who is the whole system.", "Substitute cover|Lesson plans|Leadership pipeline"],
  ["universities", "Universities", "Education", "universities", "university,faculty,college,dean", "Chairs, grants and sabbaticals on different clocks.", "Grant handover|Chair vacancy|Tenure pipeline"],
  ["tvet", "TVET & vocational", "Education", "schools", "tvet,vocational,training", "Workshops that stop when the instructor is away.", "Workshop cover|Assessor licences"],
  ["research", "Research institutes", "Education", "universities", "research,laboratory,institute", "Labs and principal investigators who are the grant.", "PI handover|Lab continuity"],
  ["hospitals", "Hospitals", "Health & Social Care", "healthcare", "hospital,ward,clinician,nurse", "A ward cannot pause because a charge nurse is out.", "Credential expiry|Shift cover|Patient handoff"],
  ["clinics", "Clinics", "Health & Social Care", "healthcare", "clinic,primary care", "Small clinical teams with no spare roster.", "Locum cover|Licence clocks"],
  ["pharmacy", "Pharmacies", "Health & Social Care", "healthcare", "pharmacy,pharmacist", "A responsible pharmacist is a legal requirement, not a nice-to-have.", "Responsible pharmacist|Dispensing cover"],
  ["social-care", "Social care", "Health & Social Care", "healthcare", "social work,elderly,care home", "Continuity of care for people who cannot wait.", "Case handover|Safeguarding"],
  ["government", "Ministries & civil service", "Government & Public Administration", "public", "government,ministry,civil service", "Statutory work that must survive a transfer.", "File ownership|Acting appointments"],
  ["municipal", "Municipalities", "Government & Public Administration", "public", "city,municipal,assembly", "Services the city notices the morning someone is absent.", "Service continuity|Acting directors"],
  ["regulators", "Regulators", "Government & Public Administration", "public", "regulator,authority", "Decisions that need a named, fit officer.", "Fit and proper|Case ownership"],
  ["military", "Military", "Defense, Security & Emergency", "public", "military,defence,defense", "Command that must have a named relief.", "Command succession|Readiness"],
  ["police", "Police", "Defense, Security & Emergency", "public", "police,law enforcement", "Shifts, ranks and posts that cannot sit empty.", "Shift cover|Rank pipeline"],
  ["fire", "Fire & rescue", "Defense, Security & Emergency", "industrial", "fire,rescue,emergency", "Crews and appliances that need a qualified officer.", "Crew cover|Ticket expiry"],
  ["security", "Private security", "Defense, Security & Emergency", "industrial", "security,guarding", "Sites that fail if the supervisor does not show.", "Site relief|Licences"],
  ["farms", "Crop & livestock farms", "Agriculture, Forestry & Fishing", "agriculture", "farm,agriculture,livestock,crop", "Seasons do not wait, and the next generation is the plan.", "Seasonal cover|Generational handover"],
  ["cooperatives", "Agricultural cooperatives", "Agriculture, Forestry & Fishing", "agriculture", "cooperative,cocoa,agribusiness", "Member businesses with shared assets and shared risk.", "Committee succession|Asset records"],
  ["forestry", "Forestry", "Agriculture, Forestry & Fishing", "agriculture", "forestry,timber", "Long cycles and crews in the field.", "Crew cover|Safety tickets"],
  ["aquaculture", "Aquaculture", "Agriculture, Forestry & Fishing", "agriculture", "fish,aquaculture", "Stock that needs a person every day.", "Daily cover|Water systems"],
  ["mining", "Mining & quarrying", "Mining, Oil, Gas & Energy", "industrial", "mine,mining,quarry", "Permits, shifts and a superintendent who is the control.", "Safety tickets|Shift relief"],
  ["oil-gas", "Oil & gas", "Mining, Oil, Gas & Energy", "industrial", "oil,gas,energy,upstream", "Rotations and safety-critical roles.", "Rotation cover|Permit to work"],
  ["utilities-power", "Power & renewables", "Mining, Oil, Gas & Energy", "industrial", "power,renewable,utility,grid", "Control rooms that stay staffed.", "Control-room roster|Licence"],
  ["manufacturing", "Manufacturing", "Manufacturing & Industry", "industrial", "factory,manufacturing,plant", "Lines that stop when one certified operator is out.", "Line cover|Quality owners"],
  ["fmcg", "FMCG", "Manufacturing & Industry", "industrial", "fmcg,consumer goods", "Plants and sales teams on the same calendar.", "Plant relief|Route cover"],
  ["construction", "Construction", "Construction & Real Estate", "industrial", "construction,contractor,site", "Sites with permits, plant and a named supervisor.", "Site supervisor|Ticket expiry"],
  ["architecture", "Architecture & engineering", "Construction & Real Estate", "corporate", "architect,engineering,design firm", "Project directors who are the client relationship.", "Project handover|Principal risk"],
  ["real-estate", "Real estate", "Construction & Real Estate", "commerce", "property,real estate,estate agent", "Portfolios that follow a person, not a system.", "Portfolio handover|Agency continuity"],
  ["retail", "Retail", "Wholesale & Retail", "commerce", "retail,shop,supermarket", "Floors that need a keyholder every hour they are open.", "Keyholder cover|Peak staffing"],
  ["ecommerce", "E-commerce", "Wholesale & Retail", "corporate", "ecommerce,marketplace,online retail", "Ops and product in one small team.", "On-call|Founder dependency"],
  ["wholesale", "Wholesale & distribution", "Wholesale & Retail", "commerce", "wholesale,distribution", "Routes and warehouses with thin supervision.", "Route cover|Warehouse lead"],
  ["airlines", "Airlines & airports", "Transport, Logistics & Aviation", "industrial", "airline,airport,aviation", "Regulated posts and a roster that is the product.", "Crew legality|Station cover"],
  ["logistics", "Logistics & shipping", "Transport, Logistics & Aviation", "industrial", "logistics,shipping,port,courier", "Gates, yards and a dispatcher who knows every lane.", "Dispatch cover|Yard supervisor"],
  ["rail", "Rail & road transport", "Transport, Logistics & Aviation", "industrial", "rail,trucking,transport", "Duties that are illegal to run short.", "Duty cover|Licence hours"],
  ["hotels", "Hotels", "Hospitality, Tourism & Food Service", "commerce", "hotel,hospitality", "A duty manager is the building.", "Duty manager|Guest recovery"],
  ["restaurants", "Restaurants", "Hospitality, Tourism & Food Service", "commerce", "restaurant,food service,chef", "A service that collapses without the pass.", "Service cover|Head chef risk"],
  ["travel", "Travel & events", "Hospitality, Tourism & Food Service", "commerce", "travel,events,tourism", "Experiences sold by people who also deliver them.", "Event lead|Account cover"],
  ["software", "Software & IT services", "Technology & Telecommunications", "corporate", "software,saas,it,startup", "Systems knowledge trapped in a few engineers.", "Bus factor|On-call|Staff+ bench"],
  ["telecom", "Telecoms", "Technology & Telecommunications", "corporate", "telecom,mobile network", "Networks and shops, both needing cover.", "NOC roster|Store managers"],
  ["media", "Media & entertainment", "Media, Arts & Entertainment", "corporate", "media,broadcast,film,studio", "Shows and newsrooms with a named editor.", "Editor cover|Show runner"],
  ["sports", "Sports clubs", "Media, Arts & Entertainment", "community", "sports,club,football", "Technical staff and a season that does not slip.", "Coaching cover|Medical staff"],
  ["law", "Law firms", "Professional Services", "corporate", "law,lawyer,chambers", "Matters that follow a partner out the door.", "Matter handover|Partnership pipeline"],
  ["accounting", "Accounting", "Professional Services", "corporate", "accounting,audit,firm", "Filing seasons and partners who are the client.", "Season cover|Partner succession"],
  ["consulting", "Consulting", "Professional Services", "corporate", "consulting,advisory", "Engagements owned by individuals.", "Engagement handover|Staffing"],
  ["ngo", "NGOs & foundations", "Non-profit & Community", "community", "ngo,nonprofit,charity,foundation", "Programmes that are a person with a grant.", "Grant owner|Programme handover"],
  ["unions", "Unions & associations", "Non-profit & Community", "community", "union,association", "Elected roles with a real handover problem.", "Officer succession|Secretariat"],
  ["churches", "Churches & faith bodies", "Faith-based Organizations", "community", "church,mosque,temple,faith,ministry", "Leadership that is pastoral and operational at once.", "Leadership pipeline|Safeguarding|Volunteer cover"],
  ["water", "Water & waste", "Utilities & Environment", "industrial", "water,waste,environment", "Essential services with licensed operators.", "Operator tickets|On-call"],
  ["salons", "Personal services", "Personal & Household Services", "commerce", "salon,repair,cleaning,family business", "A family business where the diary is the person.", "Chair cover|Owner dependency"],
  ["international", "International organisations", "International Organizations", "public", "un,embassy,multilateral", "Postings, rotations and a duty of continuity.", "Rotation|Duty officer"],
  ["other", "My sector is not listed", "Other", "generic", "other,custom,not listed", "Describe the work. Aegis starts from the generic pack and lets you name every term.", "Unknown labels|Mixed workforce|No template"],
];

export const SECTORS: Sector[] = ROWS.map(([slug, name, group, packSlug, keywords, blurb, pains]) => ({
  slug,
  name,
  group,
  packSlug,
  keywords: keywords.split(","),
  blurb,
  pains: pains.split("|"),
}));

export const SECTOR_GROUPS = [...new Set(SECTORS.map((s) => s.group))];

export function sectorBySlug(slug: string) {
  return SECTORS.find((s) => s.slug === slug);
}

export function searchSectors(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return SECTORS;
  return SECTORS.filter((s) => {
    const hay = `${s.name} ${s.group} ${s.keywords.join(" ")} ${s.blurb}`.toLowerCase();
    return q.split(/\s+/).every((part) => hay.includes(part));
  });
}
