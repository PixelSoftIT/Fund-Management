// Links and wording for the public home page. Edit here to change them.
export const SITE = {
  mainSiteUrl: 'https://dhammasarana.org.au/',
  mainSiteLabel: 'dhammasarana.org.au',
  administeredBy: 'Buddhist Sri Lankan Association of Victoria (BSAV)',
  region: 'Keysborough, Victoria',
  // Images served from the current temple website (so they stay in step with it). If an image cannot
  // load it is simply hidden. To use your own copies instead, put the files in frontend/public/photos/
  // and change these to '/photos/your-file.jpg'.
  logoIcon: 'https://dhammasarana.org.au/wp-content/uploads/2020/01/cropped-Logo-270x270.png',
  photos: [
    { url: 'https://dhammasarana.org.au/wp-content/uploads/2019/12/2855_image_80806559_3409174365822683_1783936068215635968_o.jpg', alt: 'A Dhamma talk in English at the temple' },
  ],
  // Bank transfer details as published on the temple website's donations page
  bank: { accountName: 'BSAV', bank: 'NAB', bsb: '083-191', accountNumber: '66-446-2136' },
  visiting: [
    'The temple is open to the public until 10:00 pm.',
    'Best times to phone: 9:00-10:00 am or 4:00-7:00 pm. Please avoid 7:30-8:15 pm (evening pooja) and Sunday afternoons from 1:30 pm (Sunday School).',
  ],
  // Pages on the main temple website that this app links out to
  links: {
    programs: 'https://dhammasarana.org.au/regular-programs/',
    sundaySchool: 'https://dhammasarana.org.au/sunday-school/',
    library: 'https://dhammasarana.org.au/library/',
    news: 'https://dhammasarana.org.au/latest-news/',
    contact: 'https://dhammasarana.org.au/contact-us/',
    about: 'https://dhammasarana.org.au/about-us/',
    childSafety: 'https://dhammasarana.org.au/',
  },
  social: [
    { label: 'Facebook', url: 'https://www.facebook.com/Dhamma-sarana-Temple-143633515710134/' },
    { label: 'YouTube', url: 'https://www.youtube.com/channel/UCkUnFUhg8x6ofberRxWp2WQ' },
    { label: 'WhatsApp community', url: 'https://chat.whatsapp.com/FkHibdaMLN8LodgHW5lbG3' },
  ],
  emails: {
    general: 'info@dhammasarana.org.au',
    secretary: 'secretary@dhammasarana.org.au',
    accounts: 'accounts@dhammasarana.org.au',
  },
  phoneDisplay: '(03) 9799 3858',
  phoneLink: '+61397993858',
  address: '329-335 Greens Road, Keysborough VIC 3173, Australia',
  // Photos from the temple website used on the Programs page
  programPhotos: [
    { url: 'https://dhammasarana.org.au/wp-content/uploads/2019/08/04-Mindful-Sitting.jpg', alt: 'Mindful sitting at a Dhamma sermon' },
    { url: 'https://dhammasarana.org.au/wp-content/uploads/2019/07/IMG_2521.jpg', alt: 'Monthly Atavisi Pooja' },
    { url: 'https://dhammasarana.org.au/wp-content/uploads/2019/08/Sati-Pasala-Children-at-the-UN-Day-of-Vesak-Celebrations-19.jpg', alt: 'Sati Pasala children at the UN Day of Vesak celebrations' },
  ],
  membership: { fee: '$180 per year', eligibility: 'Full membership is open to a Sri Lankan-born Buddhist, or a person with at least one parent who is.' },
}
