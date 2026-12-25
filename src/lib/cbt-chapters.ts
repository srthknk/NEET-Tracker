import type { PracticeSubject } from "@/lib/types";

export const chapterWiseSubjects = [
  "Physics",
  "Physical Chemistry",
  "Inorganic Chemistry",
  "Organic Chemistry",
  "Botany",
  "Zoology",
] as const;

export type ChapterWiseSubject = (typeof chapterWiseSubjects)[number];
export type ChapterWiseClass = "Class 11" | "Class 12";

export const chapterWiseChapterList: Record<
  ChapterWiseSubject,
  Record<ChapterWiseClass, string[]>
> = {
  Physics: {
    "Class 11": [
      "Units and Measurements",
      "Motion in a Straight Line",
      "Motion in a Plane",
      "Laws of Motion",
      "Work, Energy and Power",
      "System of Particles and Rotational Motion",
      "Gravitation",
      "Mechanical Properties of Solids",
      "Mechanical Properties of Fluids",
      "Thermal Properties of Matter",
      "Thermodynamics",
      "Kinetic Theory",
      "Oscillations",
      "Waves",
    ],
    "Class 12": [
      "Electric Charges and Fields",
      "Electrostatic Potential and Capacitance",
      "Current Electricity",
      "Moving Charges and Magnetism",
      "Magnetism and Matter",
      "Electromagnetic Induction",
      "Alternating Current",
      "Electromagnetic Waves",
      "Ray Optics and Optical Instruments",
      "Wave Optics",
      "Dual Nature of Radiation and Matter",
      "Atoms",
      "Nuclei",
      "Semiconductor Electronics",
    ],
  },
  "Physical Chemistry": {
    "Class 11": [
      "Some Basic Concepts of Chemistry",
      "Structure of Atom",
      "Thermodynamics",
      "Equilibrium",
      "Redox Reactions",
    ],
    "Class 12": ["Solutions", "Electrochemistry", "Chemical Kinetics"],
  },
  "Inorganic Chemistry": {
    "Class 11": [
      "Classification of Elements and Periodicity in Properties",
      "Chemical Bonding and Molecular Structure",
      "The p-Block Elements (Groups 13 and 14)",
    ],
    "Class 12": ["The d- and f-Block Elements", "Coordination Compounds"],
  },
  "Organic Chemistry": {
    "Class 11": [
      "Organic Chemistry: Some Basic Principles and Techniques",
      "Hydrocarbons",
    ],
    "Class 12": [
      "Haloalkanes and Haloarenes",
      "Alcohols, Phenols and Ethers",
      "Aldehydes, Ketones and Carboxylic Acids",
      "Amines",
      "Biomolecules",
    ],
  },
  Botany: {
    "Class 11": [
      "The Living World",
      "Biological Classification",
      "Plant Kingdom",
      "Morphology of Flowering Plants",
      "Anatomy of Flowering Plants",
      "Cell: The Unit of Life",
      "Cell Cycle and Cell Division",
      "Photosynthesis in Higher Plants",
      "Respiration in Plants",
      "Plant Growth and Development",
    ],
    "Class 12": [
      "Sexual Reproduction in Flowering Plants",
      "Principles of Inheritance and Variation",
      "Molecular Basis of Inheritance",
      "Microbes in Human Welfare",
      "Organisms and Populations",
      "Ecosystem",
      "Biodiversity and Conservation",
    ],
  },
  Zoology: {
    "Class 11": [
      "Animal Kingdom",
      "Structural Organisation in Animals",
      "Biomolecules",
      "Breathing and Exchange of Gases",
      "Body Fluids and Circulation",
      "Excretory Products and their Elimination",
      "Locomotion and Movement",
      "Neural Control and Coordination",
      "Chemical Coordination and Integration",
    ],
    "Class 12": [
      "Human Reproduction",
      "Reproductive Health",
      "Evolution",
      "Human Health and Disease",
      "Biotechnology: Principles and Processes",
      "Biotechnology and its Applications",
    ],
  },
};

export function getChapterWisePracticeSubject(
  subject: ChapterWiseSubject,
): Exclude<PracticeSubject, "Other" | "Biology"> {
  if (
    subject === "Physical Chemistry" ||
    subject === "Inorganic Chemistry" ||
    subject === "Organic Chemistry"
  ) {
    return "Chemistry";
  }
  return subject;
}
