export const FIELDS = [
  'Software Engineering',
  'Data & AI',
  'Design',
  'Marketing',
  'Product',
  'Cloud & DevOps',
  'Cybersecurity',
  'Core Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Electrical Engineering',
  'Electronics & Embedded',
  'Business & Finance',
  'Research',
  'Education'
];

export const MODES = ['Remote', 'Hybrid', 'On-site'];
export const DURATIONS = [1, 2, 3, 4, 6, 12];
export const COMPANY_TYPES = ['MNC', 'Startup', 'PSU/Govt', 'Research', 'Program'];
export const PAID_STATUS = ['paid', 'unpaid', 'unknown'];
export const INTERNSHIP_SORTS = ['relevance', 'newest', 'deadline', 'stipend'];
export const COURSE_PRICING = ['free', 'paid'];
export const ELIGIBILITY = [
  'Any student',
  'Undergraduate',
  'Graduate',
  'Recent graduate',
  'School student'
];
export const COURSE_CATEGORIES = [
  'Frontend Development', 'UI/UX Design', 'Computer Science',
  'Data Science & AI', 'Backend Development', 'Software Engineering',
  'Cybersecurity', 'Cloud & DevOps', 'Product Management', 'Marketing',
  'Mobile Development', 'Career & Soft Skills'
];
export const COURSE_LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
export const VIDEO_CATEGORIES = ['Internship Prep', 'Skills'];
export const VIDEO_TOPICS = [
  'Finding internships', 'Resume & CV', 'Cover letters & outreach',
  'LinkedIn & personal brand', 'GitHub & portfolio', 'Interview preparation',
  'Aptitude & reasoning', 'DSA & coding tests', 'Role-specific preparation',
  'Open source & hackathons', 'Workplace skills', 'Free certifications'
];
export const VIDEO_LANGUAGES = ['English', 'Hindi', 'Other'];
export const VIDEO_LEVELS = COURSE_LEVELS;
export const VIDEO_DURATION_FILTERS = ['all', 'under-10', '10-30', 'over-30', 'varies'];
export const LEARNING_PATH_IDS = [
  'web-development-basics',
  'python-foundations',
  'c-programming-basics',
  'data-and-ai-foundations',
  'resume-and-interview-preparation',
  'ui-ux-foundations',
  'cybersecurity-foundations'
];
export const DEFAULT_PATH_PASS_MARK = 70;

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
  'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Puducherry', 'Chandigarh'
];

export const CITIES_BY_STATE = {
  'Andhra Pradesh': ['Amaravati', 'Gadanki', 'Sriharikota', 'Visakhapatnam', 'Vijayawada'],
  'Arunachal Pradesh': ['Itanagar'],
  Assam: ['Guwahati'],
  Bihar: ['Patna'],
  Chandigarh: ['Chandigarh'],
  Chhattisgarh: ['Raipur'],
  Delhi: ['New Delhi'],
  Goa: ['Panaji'],
  Gujarat: ['Ahmedabad', 'Gandhinagar', 'Surat', 'Vadodara'],
  Haryana: ['Gurugram', 'Faridabad'],
  'Himachal Pradesh': ['Shimla'],
  Jharkhand: ['Ranchi'],
  Karnataka: ['Bengaluru', 'Hassan', 'Mysuru', 'Mangalore'],
  Kerala: ['Kochi', 'Thiruvananthapuram'],
  'Madhya Pradesh': ['Bhopal', 'Indore'],
  Maharashtra: ['Mumbai', 'Pune', 'Nagpur', 'Navi Mumbai'],
  Manipur: ['Imphal'],
  Meghalaya: ['Shillong'],
  Mizoram: ['Aizawl'],
  Nagaland: ['Kohima'],
  Odisha: ['Bhubaneswar'],
  Punjab: ['Chandigarh', 'Ludhiana', 'Amritsar'],
  Rajasthan: ['Jaipur', 'Udaipur'],
  Sikkim: ['Gangtok'],
  'Tamil Nadu': ['Chennai', 'Coimbatore', 'Mahendragiri'],
  Telangana: ['Hyderabad'],
  Tripura: ['Agartala'],
  'Uttar Pradesh': ['Noida', 'Lucknow', 'Kanpur'],
  Uttarakhand: ['Dehradun'],
  'West Bengal': ['Kolkata'],
  'Jammu and Kashmir': ['Srinagar', 'Jammu'],
  Ladakh: ['Leh'],
  Puducherry: ['Puducherry']
};

export const STIPEND_RANGES = [
  { id: 'under-10000', label: 'Under ₹10,000', min: 0, max: 9999 },
  { id: '10000-25000', label: '₹10,000–₹25,000', min: 10000, max: 25000 },
  { id: 'over-25000', label: 'Over ₹25,000', min: 25001, max: null }
];

export const DEGREES = [
  { id: 'be-btech', label: 'B.E/B.Tech', aliases: ['BE', 'B.E.', 'BTech', 'B.Tech', 'Bachelor of Engineering', 'Bachelor of Technology'] },
  { id: 'mba-pgdm', label: 'MBA/PGDM', aliases: ['MBA', 'PGDM', 'Master of Business Administration'] }
];

export const COMPANY_OWNERSHIPS = [
  'Private',
  'Public Sector',
  'Government',
  'Research',
  'Startup',
  'Conglomerate group'
];

export const ENGINEERING_BRANCHES = [
  { id: 'computer-science-engineering', label: 'Computer Science & Engineering (CSE)', aliases: ['CSE', 'Computer Engineering', 'Computer Science'] },
  { id: 'information-technology', label: 'Information Technology', aliases: ['IT', 'Information Tech'] },
  { id: 'ai-data-science', label: 'AI & Data Science', aliases: ['AI', 'AI-DS', 'AIDS', 'Artificial Intelligence', 'Data Science'] },
  { id: 'cybersecurity', label: 'Cybersecurity', aliases: ['Cyber Security', 'Information Security'] },
  { id: 'electronics-communication', label: 'Electronics & Communication (ECE)', aliases: ['ECE', 'E&TC', 'E and TC', 'Electronics and Communication', 'Electronics'] },
  { id: 'electrical-electronics', label: 'Electrical & Electronics (EEE)', aliases: ['EEE', 'Electrical and Electronics'] },
  { id: 'electrical', label: 'Electrical', aliases: ['Electrical Engineering', 'EE'] },
  { id: 'instrumentation-control', label: 'Instrumentation & Control', aliases: ['Instrumentation', 'Control Engineering'] },
  { id: 'mechanical', label: 'Mechanical', aliases: ['Mechanical Engineering', 'Mech'] },
  { id: 'automobile', label: 'Automobile', aliases: ['Auto', 'Automotive Engineering', 'Automobile Engineering'] },
  { id: 'mechatronics-robotics', label: 'Mechatronics & Robotics', aliases: ['Mechatronics', 'Robotics'] },
  { id: 'production-industrial', label: 'Production/Industrial', aliases: ['Production Engineering', 'Industrial Engineering'] },
  { id: 'civil', label: 'Civil', aliases: ['Civil Engineering'] },
  { id: 'structural-construction', label: 'Structural/Construction', aliases: ['Structural Engineering', 'Construction Engineering'] },
  { id: 'chemical', label: 'Chemical', aliases: ['Chem', 'Chemical Engineering'] },
  { id: 'petroleum', label: 'Petroleum', aliases: ['Petroleum Engineering'] },
  { id: 'aerospace-aeronautical', label: 'Aerospace/Aeronautical', aliases: ['Aerospace Engineering', 'Aeronautical Engineering', 'Aero'] },
  { id: 'marine-naval', label: 'Marine/Naval', aliases: ['Marine Engineering', 'Naval Architecture'] },
  { id: 'metallurgical-materials', label: 'Metallurgical & Materials', aliases: ['Metallurgy', 'Materials Engineering'] },
  { id: 'mining', label: 'Mining', aliases: ['Mining Engineering'] },
  { id: 'biotechnology', label: 'Biotechnology', aliases: ['Biotech'] },
  { id: 'biomedical', label: 'Biomedical', aliases: ['Biomedical Engineering'] },
  { id: 'agricultural', label: 'Agricultural', aliases: ['Agri', 'Agricultural Engineering'] },
  { id: 'food-technology', label: 'Food Technology', aliases: ['Food Tech', 'Food Engineering'] },
  { id: 'textile', label: 'Textile', aliases: ['Textile Engineering'] },
  { id: 'environmental', label: 'Environmental', aliases: ['Environmental Engineering'] },
  { id: 'telecommunication', label: 'Telecommunication', aliases: ['Telecom', 'Telecommunications Engineering'] }
];

export const MBA_SPECIALIZATIONS = [
  { id: 'marketing', label: 'Marketing', aliases: ['Brand Management', 'Digital Marketing'] },
  { id: 'finance', label: 'Finance', aliases: ['Corporate Finance', 'Investment Banking'] },
  { id: 'banking', label: 'Banking', aliases: ['Banking and Financial Services'] },
  { id: 'human-resources', label: 'Human Resources', aliases: ['HR', 'Human Resource Management'] },
  { id: 'operations-supply-chain', label: 'Operations & Supply Chain', aliases: ['Operations', 'Supply Chain', 'Logistics'] },
  { id: 'business-analytics', label: 'Business Analytics', aliases: ['Analytics', 'Business Data Analytics'] },
  { id: 'it-systems', label: 'IT/Systems', aliases: ['IT Management', 'Information Systems', 'Systems'] },
  { id: 'international-business', label: 'International Business', aliases: ['IB', 'Global Business'] },
  { id: 'entrepreneurship', label: 'Entrepreneurship', aliases: ['Startup Management'] },
  { id: 'healthcare-hospital-management', label: 'Healthcare/Hospital Management', aliases: ['Healthcare Management', 'Hospital Management', 'Health Administration'] },
  { id: 'agribusiness', label: 'Agri-business', aliases: ['Agribusiness', 'Agricultural Business'] },
  { id: 'retail-fmcg', label: 'Retail/FMCG', aliases: ['Retail Management', 'FMCG'] },
  { id: 'public-policy-rural-management', label: 'Public Policy/Rural Management', aliases: ['Public Policy', 'Rural Management', 'Development Management'] },
  { id: 'general-management-consulting', label: 'General Management/Consulting', aliases: ['General Management', 'Consulting', 'Strategy'] }
];

export const PROGRAM_TYPES = [
  'Internship',
  'Summer internship',
  'Winter internship',
  'Industrial training',
  'Apprenticeship/Trainee',
  'Research fellowship',
  'Live project',
  'Summer placement'
];

export const STUDY_YEARS = [
  { id: '1', label: 'Year 1' },
  { id: '2', label: 'Year 2' },
  { id: '3', label: 'Year 3' },
  { id: '4', label: 'Year 4' },
  { id: '5', label: 'Year 5+' }
];

const ACADEMIC_SEARCH_ALIASES = Object.fromEntries(
  [...DEGREES, ...ENGINEERING_BRANCHES, ...MBA_SPECIALIZATIONS]
    .flatMap(({ id, label, aliases }) => [label, ...aliases].map(alias => [
      alias.toLowerCase(),
      [id, label, ...aliases]
    ]))
);

export const SEARCH_ALIASES = {
  cv: ['resume'],
  resume: ['cv'],
  job: ['internship', 'career'],
  internships: ['internship', 'placement'],
  interview: ['hr', 'technical interview'],
  portfolio: ['github', 'projects', 'personal website'],
  'cold email': ['recruiter outreach', 'cover letter'],
  aptitude: ['reasoning', 'placement test'],
  dsa: ['data structures', 'algorithms', 'coding test'],
  gsoc: ['open source', 'summer of code'],
  certificate: ['certification', 'nptel', 'swayam'],
  ml: ['machine learning', 'data ai'],
  ai: ['artificial intelligence', 'machine learning'],
  blr: ['bengaluru', 'bangalore'],
  bangalore: ['bengaluru'],
  gurgaon: ['gurugram'],
  bombay: ['mumbai'],
  'web dev': ['web development', 'frontend', 'software engineering'],
  sde: ['software development engineer', 'software engineering'],
  embedded: ['embedded systems', 'electronics embedded', 'core engineering'],
  civil: ['civil engineering', 'core engineering'],
  core: ['core engineering', 'civil engineering', 'mechanical engineering', 'electrical engineering', 'electronics embedded'],
  research: ['research internship', 'summer research'],
  govt: ['government', 'psu/govt'],
  psu: ['psu/govt', 'government'],
  frontend: ['front end', 'web development'],
  devops: ['cloud devops', 'cloud & devops'],
  hyd: ['hyderabad'],
  pune: ['pune'],
  ncr: ['noida', 'gurugram', 'delhi'],
  ...ACADEMIC_SEARCH_ALIASES
};
