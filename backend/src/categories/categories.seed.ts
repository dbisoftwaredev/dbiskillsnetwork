export type CategorySector = 'TELECOMMS' | 'TECH' | 'ICT';

export interface SeedCategory {
  slug: string;
  name: string;
  sector: CategorySector;
  description: string;
}

export const INITIAL_CATEGORIES: SeedCategory[] = [
  // TELECOMMS
  {
    slug: 'fibre-optics-transmission',
    name: 'Fibre Optics & Transmission',
    sector: 'TELECOMMS',
    description: 'Metro and FTTH optical fiber splicing, OTDR testing, DWDM, and transmission links.',
  },
  {
    slug: 'rf-4g-5g-ran',
    name: 'RF / 4G / 5G & RAN',
    sector: 'TELECOMMS',
    description: 'Radio frequency link planning, drive testing, BTS/gNodeB integration, and RAN optimization.',
  },
  {
    slug: 'tower-rigging-telecom-power',
    name: 'Tower Rigging & Telecom Power',
    sector: 'TELECOMMS',
    description: 'Working-at-height rigging safety, 48V DC rectifiers, solar-hybrid power, and site earthing.',
  },
  {
    slug: 'satellite-microwave-backhaul',
    name: 'Satellite & Microwave Backhaul',
    sector: 'TELECOMMS',
    description: 'Point-to-point microwave alignment, VSAT terminals, and carrier backhaul maintenance.',
  },
  // TECH
  {
    slug: 'software-web-engineering',
    name: 'Software & Web Engineering',
    sector: 'TECH',
    description: 'Full-stack TypeScript, APIs, databases, and scalable web application engineering.',
  },
  {
    slug: 'cloud-devops',
    name: 'Cloud & DevOps',
    sector: 'TECH',
    description: 'Cloud infrastructure, containers, CI/CD pipelines, and observability.',
  },
  {
    slug: 'cybersecurity-soc',
    name: 'Cybersecurity & SOC',
    sector: 'TECH',
    description: 'Zero-trust IAM, SIEM threat monitoring, carrier firewalls, and incident response.',
  },
  {
    slug: 'data-analytics-applied-ai',
    name: 'Data Analytics & Applied AI',
    sector: 'TECH',
    description: 'Python automation, telemetry analytics, SQL reporting, and applied machine learning.',
  },
  // ICT
  {
    slug: 'ip-networking-noc',
    name: 'IP Networking & NOC',
    sector: 'ICT',
    description: 'Enterprise/ISP routing (OSPF/BGP), switching, VLANs, MPLS, and 24/7 NOC fault triage.',
  },
  {
    slug: 'digital-literacy-workplace-ict',
    name: 'Digital Literacy & Workplace ICT',
    sector: 'ICT',
    description: 'Foundational digital productivity, collaboration tools, and cyber hygiene for youth & SMEs.',
  },
  {
    slug: 'it-support-infrastructure',
    name: 'IT Support & Infrastructure',
    sector: 'ICT',
    description: 'Hardware diagnostics, OS administration, helpdesk operations, and structured cabling.',
  },
  {
    slug: 'enterprise-systems-governance',
    name: 'Enterprise Systems & Governance',
    sector: 'ICT',
    description: 'ITIL service management, NDPA data protection awareness, and enterprise systems support.',
  },
];
