// Field rules for the enrolment form. The SAME file is copied to frontend/src/lib/enrolmentRules.ts,
// so the browser shows the message straight away and the server enforces it again.
// Pure functions, no imports.

const NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]{0,99}$/u
const PLACE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]{1,59}$/u
const WORDS = /^[\p{L}\p{M}][\p{L}\p{M} .'’\/-]{1,39}$/u
const ADDRESS = /^(?=.*\p{L})[\p{L}\p{M}\p{N} ,.\/#'’&()-]{3,200}$/u
const SCHOOL = /^(?=(?:.*\p{L}){3})[\p{L}\p{M}\p{N} .,'’&()\/-]{3,100}$/u
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/
const YEAR_LEVEL = /^(?:(?:prep|foundation|kinder(?:garten)?|pre-?school|not at school|early learning)|(?:(?:year|yr|grade|gr|y)\s*)?\d{1,2}(?:\s*(?:st|nd|rd|th))?(?:\s*[\/-]\s*\d{1,2})?(?:\s*(?:grade|year))?|(?:prep|foundation|kinder)\s*[\/-]\s*\d{1,2}|vce|vcal)$/i
const POSTCODE = /^\d{4}$/

const blank = (v: any) => v === undefined || v === null || String(v).trim() === ''
const t = (v: any) => String(v ?? '').trim()

export function checkName(v: any, label: string, required = true): string | null {
  if (blank(v)) return required ? `${label} is required.` : null
  return NAME.test(t(v)) ? null : `${label} must be a name: letters only (spaces, hyphens, apostrophes and full stops are fine).`
}
export function checkPhone(v: any, label: string, required = false): string | null {
  if (blank(v)) return required ? `${label} is required.` : null
  const s = t(v), digits = s.replace(/\D/g, '')
  return /^[0-9 +()-]{8,20}$/.test(s) && digits.length >= 8 && digits.length <= 15 ? null : `${label} must be a phone number, for example 0412 345 678.`
}
export function checkEmail(v: any, label: string, required = false): string | null {
  if (blank(v)) return required ? `${label} is required.` : null
  return t(v).length <= 254 && EMAIL.test(t(v)) ? null : `${label} must be a valid email address.`
}
export function checkPostcode(v: any, label = 'Postcode', required = false): string | null {
  if (blank(v)) return required ? `${label} is required.` : null
  return POSTCODE.test(t(v)) ? null : `${label} must be 4 digits.`
}
const checkWith = (re: RegExp, v: any, label: string, msg: string, required = false): string | null =>
  blank(v) ? (required ? `${label} is required.` : null) : re.test(t(v)) ? null : `${label} ${msg}`
const checkText = (v: any, label: string, max = 500): string | null =>
  blank(v) ? null : t(v).length > max ? `${label} must be ${max} characters or fewer.` : /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(t(v)) ? `${label} has characters that are not allowed.` : null

function ageOn(dob: string, today: string): number {
  const [y, m, d] = dob.split('-').map(Number), [ty, tm, td] = today.split('-').map(Number)
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0)
}

// r = the form as sent by the browser. today = 'YYYY-MM-DD'.
export function checkEnrolment(r: any, today: string): string | null {
  const first = (...errs: (string | null)[]) => errs.find((e) => e) ?? null
  const top = first(
    checkName(r.guardian1Name, 'Guardian 1 full name'),
    checkPhone(r.guardian1Phone, 'Guardian 1 mobile', true),
    checkEmail(r.guardian1Email, 'Guardian 1 email'),
    checkName(r.guardian2Name, 'Guardian 2 full name', false),
    checkPhone(r.guardian2Phone, 'Guardian 2 mobile'),
    checkEmail(r.guardian2Email, 'Guardian 2 email'),
    (!blank(r.guardian1Email) && String(r.guardian1Email).trim().toLowerCase() === String(r.guardian2Email ?? '').trim().toLowerCase()) ? 'Guardian 1 and Guardian 2 need different email addresses.' : null,
    checkWith(ADDRESS, r.homeAddress, 'Home address', 'looks wrong. Use letters, numbers and , . / # - only, for example 12 Example Street.'),
    checkWith(PLACE, r.suburb, 'Suburb', 'must be a place name (letters only).'),
    checkPostcode(r.postcode),
    r.guardiansSameAddress === false ? first(
      checkWith(ADDRESS, r.guardian2Address, 'Guardian 2 home address', 'looks wrong. Use letters, numbers and , . / # - only.', true),
      checkWith(PLACE, r.guardian2Suburb, 'Guardian 2 suburb', 'must be a place name (letters only).'),
      checkPostcode(r.guardian2Postcode, 'Guardian 2 postcode')) : null,
    checkName(r.emergencyContactName, 'Emergency contact 1 name'),
    checkPhone(r.emergencyContactMobile, 'Emergency contact 1 mobile', true),
    checkWith(WORDS, r.emergencyContactRelationship, 'Emergency contact 1 relationship', 'must be a word such as Uncle or Neighbour.'),
    checkName(r.emergencyContact2Name, 'Emergency contact 2 name', false),
    checkPhone(r.emergencyContact2Mobile, 'Emergency contact 2 mobile', !blank(r.emergencyContact2Name)),
    checkWith(WORDS, r.emergencyContact2Relationship, 'Emergency contact 2 relationship', 'must be a word such as Aunt or Friend.'),
    checkName(r.agreementName, 'The signature name', false),
    checkText(r.officeComment, 'Office comment', 1000),
  )
  if (top) return top
  const kids: any[] = Array.isArray(r.children) ? r.children : []
  const seen = new Set<string>()
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i], L = `Child ${i + 1}`
    const err = first(
      checkName(c.givenNames, `${L}: given name(s)`),
      checkName(c.familyName, `${L}: family name`),
      blank(c.dateOfBirth) ? `${L}: date of birth is required.` : null,
      checkWith(SCHOOL, c.daySchoolName, `${L}: day school`, 'must be a school name (letters, numbers and . , & ( ) - only).'),
      checkWith(YEAR_LEVEL, c.yearLevel, `${L}: school year level`, 'must be like Prep, Year 3 or Grade 5.'),
      checkWith(SCHOOL, c.sinhalaCurrentSchool, `${L}: current Sinhala school`, 'must be a school name.'),
      checkWith(SCHOOL, c.sinhalaPreviousSchool, `${L}: previous Sinhala school`, 'must be a school name.'),
      checkWith(ADDRESS, c.childAddress, `${L}: address`, 'looks wrong.'),
      checkWith(PLACE, c.childSuburb, `${L}: suburb`, 'must be a place name (letters only).'),
      checkPostcode(c.childPostcode, `${L}: postcode`),
      checkText(c.medicalCondition, `${L}: medical condition`), checkText(c.medicalPlanNotes, `${L}: medical plan`), checkText(c.medicationDetails, `${L}: medication details`),
      checkText(c.residentialStatusOther, `${L}: residential status`, 100),
    )
    if (err) return err
    const dob = t(c.dateOfBirth)
    if (!/^\d{4}-\d{2}-\d{2}/.test(dob) || Number.isNaN(Date.parse(dob.slice(0, 10)))) return `${L}: date of birth is not a valid date.`
    const d10 = dob.slice(0, 10)
    if (d10 > today) return `${L}: date of birth cannot be in the future.`
    const age = ageOn(d10, today)
    if (age < 1 || age > 21) return `${L}: please check the date of birth (children must be aged 1 to 21).`
    if (c.enrolDhammaSchool !== true && c.enrolSinhalaSchool !== true) return `${L}: tick Dhamma School, Sinhala School or both.`
    if (c.hasMedicalCondition === true && blank(c.medicalCondition)) return `${L}: describe the medical condition or allergy.`
    if (c.onMedication === true && blank(c.medicationDetails)) return `${L}: enter the medication details.`
    const key = `${t(c.givenNames).toLowerCase()}|${t(c.familyName).toLowerCase()}|${d10}`
    if (seen.has(key)) return `${L} is entered twice. Remove the duplicate.`
    seen.add(key)
  }
  return null
}
