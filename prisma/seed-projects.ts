/**
 * Seeds the Project Archive gallery with verified, publicly available
 * external project references. Every record was checked against its
 * original repository (page fetched and README read) before being
 * written here: descriptions, technologies, creators, institutions,
 * original departments, academic years and statuses only carry what
 * the source itself confirms.
 *
 * Canonical values used across the archive:
 *  - Departments: cse | aiml | ece | eee | civil | mechanical
 *  - Academic years: 2020–21 … 2026–27 (en-dash), or "Year Not Specified"
 *    ("2024/2025", "2024-2025" and "2024–25" all normalise to "2024–25").
 *    Multi-year periods reported by a source are preserved verbatim, and
 *    nothing is inferred from upload or commit dates.
 *
 * Source labels used across the archive (per the evidence each source offers):
 *  - "RVITM Student Project Reference" — repository or author profile supports
 *    an RVITM student association.
 *  - "RVITM Hackathon Project Reference" — developed at an RVITM-hosted
 *    hackathon (FantomCode). Never presented as a departmental submission.
 *  - "External Academic Project Reference" — public academic project from
 *    outside RVITM.
 *  - "Cross-disciplinary Reference" — presented under a classification that
 *    differs from its original discipline.
 *
 * Run with: bun prisma/seed-projects.ts
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

type SeedProject = {
  title: string;
  summary: string;
  departments: string[];
  academicYear: string;
  technologies?: string;
  creators?: string;
  institution?: string;
  originalDepartment?: string;
  status?: string;
  eventYear?: string; // separate metadata for hackathon/event projects — never converted into an academic year
  verificationStatus?: string;
  sourceLabel: string;
  sourceUrl: string;
  notes?: string;
  sortOrder: number;
};

const YEAR_NOT_SPECIFIED = "Year Not Specified";

const PROJECTS: SeedProject[] = [
  /* ---------------- CSE — Computer Science and Engineering ---------------- */
  {
    title: "MLOps for Retail Space Optimization",
    summary:
      "Computer-vision and behavioural-analytics platform that analyses retail CCTV footage for customer movement patterns, with YOLOv8 person detection, behaviour classification and an interactive analytics dashboard inside a complete MLOps pipeline.",
    departments: ["cse", "aiml"],
    academicYear: "2024–25",
    technologies: "Python, YOLOv8, Computer Vision, Behaviour Analytics, MLOps, Analytics Dashboard",
    creators: "Iheb Ben Taieb",
    originalDepartment: "Computer Science & Engineering",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/ihebbettaibe/MLOps-for-Retail-Space-Optimization",
    notes: "The README states the academic year as 2024–2025 and the department as Computer Science & Engineering, under supervisor Dr. Asma Ben Letaifa. Tagged for CSE and AI & ML because the subject combines computer vision with machine learning.",
    sortOrder: 1,
  },
  {
    title: "Student Project Management System",
    summary:
      "A Spring Boot web application that manages student project proposals through a structured submission, review and approval workflow between students and teachers.",
    departments: ["cse"],
    academicYear: "2024–25",
    technologies: "Java, Spring Boot, Spring MVC, PostgreSQL, Docker, Kubernetes, CI/CD",
    creators: "Simeon Minoski and Nikola Sarafimov",
    institution: "FINKI — Ss. Cyril and Methodius University in Skopje",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/nikolasarafimov/Student-Project-Management-System",
    notes: "Originally developed for a Web Programming course; the repository states the academic year as 2024/2025.",
    sortOrder: 2,
  },
  {
    title: "Hando Student Reminder System",
    summary:
      "Web-based reminder and task-management system for students, developed as a final-year Computer Science project, with email, SMS and in-app notifications, role-based student/administrator access, recurring tasks and deadline tracking.",
    departments: ["cse"],
    academicYear: "2023–24",
    technologies: "PHP, Laravel 10, MySQL, Bootstrap 5, Blade, Laravel Sanctum",
    creators: "Odafe Godfrey",
    institution: "Nasarawa State University, Keffi",
    originalDepartment: "Computer Science",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/odafe32/student-reminder-app",
    notes: "The README states it was developed as a final-year Computer Science project with the academic year 2023/2024.",
    sortOrder: 3,
  },
  {
    title: "CampusConnect — Student Utility Platform",
    summary:
      "Campus utility and student community platform that unifies institutional notices, peer-shared notes and previous-year question papers, lost-and-found recovery, timetables and transport information in one multi-tenant web application.",
    departments: ["cse"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Next.js (App Router), TypeScript, Tailwind CSS, Radix UI, Zustand, Drizzle ORM, PostgreSQL, Supabase, Zod, Playwright",
    creators: "GitHub: Amit292004",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/Amit292004/unicon",
    notes: "The repository describes a production-grade campus utility platform but does not state an academic year or a specific institution.",
    sortOrder: 4,
  },
  {
    title: "Academic Project Management System (APMS)",
    summary:
      "A web-based platform that centralises academic project records and industrial training records for a Computer Science and Engineering department, with search, submission and approval workflows.",
    departments: ["cse"],
    academicYear: "2022–2026",
    technologies: "Web application, centralized database",
    creators: "Sandip Kumar and Ahsan Noorani",
    institution: "Baba Ghulam Shah Badshah University, Rajouri (J&K)",
    originalDepartment: "Computer Science and Engineering (B.Tech major project)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/sandipkumarnke9-design/CSE_Project_Archive_System",
    notes: "Listed by the source as a B.Tech CSE Major Project; the repository states the academic period as 2022–2026, preserved here exactly as reported.",
    sortOrder: 5,
  },

  /* ------------- AI & ML — Artificial Intelligence and Machine Learning ------------- */
  {
    title: "Defect Part Identification System",
    summary:
      "AI-powered web application that detects and classifies defects in industrial parts, combining classical computer vision (SSIM, colour analysis, ORB pattern matching) with a YOLOv8 deep-learning model inside a Streamlit interface.",
    departments: ["aiml", "cse"],
    academicYear: "2025–26",
    technologies: "Python, OpenCV, scikit-image, PyTorch, YOLOv8 (Ultralytics), Streamlit",
    creators: "Sanskar Singh, Abhiyanshu Anand and Abhishek Singh",
    institution: "JSS Academy of Technical Education, Noida",
    originalDepartment: "Computer Science — AI & ML (VII semester)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/Abhi110704/Final-Project-Defect-Analyzer",
    notes: "The README states the course as VII CS-AIML (2025–2026) under supervisor Ms. Pooja Deswal at JSS Academy of Technical Education, Noida. Tagged for AI & ML and CSE because the subject is computer vision and deep learning.",
    sortOrder: 6,
  },
  {
    title: "Offline AI Chatbot Using Open-Source LLMs",
    summary:
      "An offline chatbot hosted on a local campus server and accessed over the campus WLAN, running open-source LLMs (Mistral 7B, Qwen 2.5 and Med-LLaMA) through LM Studio and OpenWebUI to answer academic and health queries without cloud APIs.",
    departments: ["aiml"],
    academicYear: "2024–25",
    technologies: "LM Studio, OpenWebUI, Mistral 7B, Qwen 2.5, Med-LLaMA, Docker, Ngrok, Ubuntu",
    creators: "Pavan Adabala",
    institution: "The Apollo University, Chittoor (Andhra Pradesh)",
    originalDepartment: "Computer Science and Engineering (Artificial Intelligence & Data Science)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/ravi5775/Mini-Project",
    notes: "B.Tech mini project; the report states the academic year as 2024–2025 under the guidance of Dr. A. B. Manju. Classified as a related AI & ML reference because the original programme is CSE (AI & Data Science).",
    sortOrder: 7,
  },
  {
    title: "Natural Language Processing Project",
    summary:
      "Course project covering core NLP techniques — text classification, clustering and topic modelling, sequence labelling with custom NER, audio processing, generative chatbots and retrieval-augmented generation — applied to a large recipe dataset.",
    departments: ["aiml"],
    academicYear: "2024–25",
    technologies: "Python, Jupyter, spaCy, TensorFlow/Keras, CLIP, RAG, scikit-learn",
    creators: "GitHub: Digioref",
    institution: "Politecnico di Milano",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/Digioref/NLP-Project",
    notes: "Developed for the Natural Language Processing course (088946) taught by Prof. Carman Mark James; the repository states the academic year as 2024/2025.",
    sortOrder: 8,
  },
  {
    title: "AI Resume Analyzer",
    summary:
      "A Flask web application that parses uploaded resumes (PDF, DOCX and TXT), vectorises their text with TF-IDF and ranks them against a job description using cosine-similarity relevance scores.",
    departments: ["aiml"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Python, Flask, scikit-learn (TF-IDF), PyPDF2, docx2txt",
    creators: "Mohit K (mohitk0110)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/mohitk0110/Resume-Analyzer",
    notes: "Listed on the creator's public AI & ML student portfolio. The repository does not state an academic year.",
    sortOrder: 9,
  },
  {
    title: "Fake News Detection",
    summary:
      "A Flask-based web app that classifies news articles as authentic or fake using a pre-trained machine-learning classifier over TF-IDF text features.",
    departments: ["aiml"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Python, Flask, scikit-learn, TF-IDF, Pandas",
    creators: "Mohit K (mohitk0110)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/mohitk0110/Fake_News_Detection",
    notes: "Listed on the creator's public AI & ML student portfolio. The repository does not state an academic year.",
    sortOrder: 10,
  },
  {
    title: "AI Object Detection",
    summary:
      "A browser-based demo that detects objects live from a device camera, running entirely on the client with a detection toggle and a frame-rate control — no backend or installation required.",
    departments: ["aiml"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Browser-based live detection (no backend)",
    creators: "Mohit K (mohitk0110)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/mohitk0110/VisionGuard",
    notes: "Published under the title “AI Object Detection” on the creator's public AI & ML student portfolio. The repository does not state an academic year.",
    sortOrder: 11,
  },

  /* ------------- ECE — Electronics and Communication Engineering ------------- */
  {
    title: "IoT-Powered Smart Energy Metering System",
    summary:
      "ESP32-based smart energy meter that measures voltage, current, power, energy and power factor with a PZEM-004T module, streams readings to ThingSpeak and visualises them on a web dashboard with cost calculation and threshold alerts.",
    departments: ["ece"],
    academicYear: "2024–25",
    technologies: "ESP32, PZEM-004T, Arduino IDE, ThingSpeak, HTML/CSS/JavaScript dashboard",
    institution: "Dr. D. Y. Patil Institute of Technology, Pimpri, Pune",
    originalDepartment: "Electronics and Telecommunication Engineering",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/Reedddeb-12/smart-energy-meter-system",
    notes: "The README states the academic year as 2024–2025 under supervisor Mrs. Noopur Gupta; the original department is stated as Electronics and Telecommunication Engineering.",
    sortOrder: 12,
  },
  {
    title: "Hand Gesture Controlled IoT System",
    summary:
      "Contactless IoT interface that recognises hand gestures with MediaPipe and OpenCV, then toggles individual LEDs over MQTT from an ESP32, using a Docker-hosted Mosquitto broker deployed on Google Cloud.",
    departments: ["ece"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Python, MediaPipe, OpenCV, ESP32, MQTT (Mosquitto), Docker, Google Cloud Platform, Arduino IDE",
    creators: "Abduvahhobov Javohir and Mansurxojayev Xojiakbar",
    institution: "Tashkent Turin Polytechnic University",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/ttpu-iot/IoTintern2025_AI_handGesture_IOT_LED",
    notes: "Stated by the source as a final-year project from an IoT internship at Tashkent Turin Polytechnic University. The repository does not state an academic year.",
    sortOrder: 13,
  },
  {
    title: "Smart Home IoT Dashboard",
    summary:
      "Django-based IoT dashboard connected to an ESP32 over MQTT that monitors photoresistor and PIR sensors and controls appliances through a relay, with manual, motion-detection and ambient-light operating modes.",
    departments: ["ece"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "ESP32 (PlatformIO), MQTT (Mosquitto), Django, SQLite, paho-mqtt",
    creators: "Yuldashev Khabibulloh, Rahimjonov Muhammadjon and Sunnatov Izzatulloh",
    institution: "Turin Polytechnic University in Tashkent",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/ttpu-iot/IoTintern2025_Smart-Home",
    notes: "Stated by the source as final project work at Turin Polytechnic University in Tashkent. The repository does not state an academic year.",
    sortOrder: 14,
  },
  {
    title: "Air Monitoring System Using ESP32 and BMP280",
    summary:
      "IoT environmental-monitoring system for small rooms that reads pressure, air-quality and climate data from BMP280, MQ-135 and DHT22 sensors on an ESP32 and serves it through a Django REST backend.",
    departments: ["ece"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "ESP32, BMP280, MQ-135, DHT22, Django, Django REST Framework, paho-mqtt, Redis",
    creators: "Ibrokhimov Muslimbek and Kenjayev Timur",
    institution: "Turin Polytechnic University in Tashkent",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/ttpu-iot/IoTintern2025_Air-monitoring-system",
    notes: "Stated by the source as final project work at Turin Polytechnic University in Tashkent. The repository does not state an academic year.",
    sortOrder: 15,
  },
  {
    title: "Simple Clap Switch Circuit using CD4017",
    summary:
      "An electronics circuit that switches a relay on a clap sound, built around the CD4017 decade counter IC.",
    departments: ["ece"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "CD4017 decade counter, relay switching",
    creators: "Arpeet Bhaisare",
    institution: "IIIT Bhopal",
    originalDepartment: "ECE (6th-semester minor project)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/Arpeet-Bhaisare/Simple-Clap-Switch-CD4017",
    notes: "Stated by the source as an ECE 6th-semester minor project at IIIT Bhopal. The repository does not state an academic year.",
    sortOrder: 16,
  },

  /* ------------- EEE — Electrical and Electronics Engineering ------------- */
  {
    title: "Home Automation — Smart Home Using IoT",
    summary:
      "An IoT-based home automation system that enables remote control of household appliances with the goals of improving comfort, security and energy efficiency.",
    departments: ["ece", "eee"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Internet of Things (IoT), remote appliance control",
    creators: "Sai Navaneet (project representative), with Manisha Lingala and Navaneet",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/sainavaneet/Smart-Home-Using-IOT",
    notes: "The source lists the participating departments as Electronics Engineering and Electrical Engineering, so it is shown under both ECE and EEE. Source-reported project period: March 1, 2022 – July 31, 2022 (5 months); no academic year is stated.",
    sortOrder: 17,
  },
  {
    title: "CubeSat Attitude Estimation Using Extended Kalman Filter",
    summary:
      "Sensor-fusion firmware that estimates a CubeSat's roll, pitch and yaw in real time with an Extended Kalman Filter over MEMS accelerometer, gyroscope and magnetometer readings on an Arduino-compatible microcontroller.",
    departments: ["eee"],
    academicYear: "2024–25",
    technologies: "C++ (Arduino), Extended Kalman Filter, MEMS IMU (MPU-6050), Magnetometer (HMC5883L/QMC5883L), Python",
    creators: "Dhafer (Electrical Engineering student)",
    institution: "École Nationale d'Ingénieurs de Sousse (ENISo)",
    originalDepartment: "Electrical Engineering (final-year project / PFE)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/dhaferknani/Extended-kalman-Filter-EKF-",
    notes: "Developed as a Final Year Engineering Project (PFE); the README states the academic year as 2024–2025.",
    sortOrder: 18,
  },
  {
    title: "Power System Protection Analysis Using ETAP",
    summary:
      "Power-system protection study of meshed and radial HV transmission networks in ETAP, covering load flow, balanced and unbalanced short-circuit analysis, and fuse, overcurrent-relay and differential protection coordination.",
    departments: ["eee"],
    academicYear: "2024–25",
    technologies: "ETAP Power Station, load flow analysis, short-circuit analysis, TCC coordination, differential protection",
    institution: "NED University of Engineering & Technology, Karachi",
    originalDepartment: "Electrical Engineering (EE-457 course)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/ahmedbilal9/power-system-protection-etap",
    notes: "Complex Engineering Problem for the EE-457 Electrical Power System Protection course; the README states the academic year as 2024–2025.",
    sortOrder: 19,
  },
  {
    title: "Differential Drive Mobile Robot Control",
    summary:
      "Bachelor's final-year electrical engineering project on the modelling, simulation and control of a differential-drive mobile robot, combining DC motor models with PID speed controllers for wheel regulation and trajectory tracking in MATLAB/Simulink.",
    departments: ["eee", "mechanical"],
    academicYear: "2024–25",
    technologies: "MATLAB, Simulink, PID control, DC motor modelling",
    creators: "Imad Arous",
    institution: "University of Science and Technology Houari Boumediene (USTHB)",
    originalDepartment: "Electrical Engineering",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/imad-arous/Differential-Drive-Mobile-Robot-Control",
    notes: "The README states the academic year as 2024–2025 under supervisor Pr. Abdelaziz Kheloui. Tagged for EEE and Mechanical Engineering because robot modelling and control are relevant to both disciplines.",
    sortOrder: 20,
  },

  /* ------------- Civil Engineering ------------- */
  {
    title: "Dream House — Residential Building Design",
    summary:
      "Architectural planning, drafting and structural design of a residential building, covering AutoCAD drawings, structural general-arrangement drawings and RCC design.",
    departments: ["civil"],
    academicYear: "2025–26",
    technologies: "AutoCAD, STAAD.Pro, RCC design",
    institution: "IIT Mandi",
    originalDepartment: "B.Tech Civil Engineering (CE353P course)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/manishgodara505/Dream-House-AutoCAD-Structural-Design",
    notes: "A group project completed for the course Civil Engineering Drawing (CE353P) in the B.Tech Civil Engineering programme; the repository states the 2025–26 academic year.",
    sortOrder: 21,
  },
  {
    title: "Traffic Vision — Vehicle Detection and Traffic Analysis",
    summary:
      "Computer-vision subsystem of a final-year civil engineering study of the Pattom Intersection (Thiruvananthapuram), using YOLO detection and ByteTrack tracking to extract vehicle counts, trajectories, speeds and queue data from CCTV footage.",
    departments: ["civil", "cse"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Python, YOLO, ByteTrack, OpenCV, SQLite, FastAPI dashboard",
    creators: "GitHub: DarkWolfHunter007",
    originalDepartment: "Civil Engineering (final-year study)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/DarkWolfHunter007/traffic-vision-final-year-project",
    notes: "Stated by the source as the computer-vision subsystem of a final-year Civil Engineering study of Pattom Intersection, Thiruvananthapuram, Kerala. Tagged for Civil Engineering and CSE because traffic analysis combines both disciplines. The repository does not state an academic year.",
    sortOrder: 22,
  },
  {
    title: "Beam Dynamics Surrogate Model Using Artificial Neural Networks",
    summary:
      "Final-year civil engineering project that trains an ANN surrogate model (TensorFlow/Keras) to predict the dynamic deflection of an Euler-Bernoulli beam on a Pasternak foundation, replacing computationally intensive analytical solutions with instant predictions.",
    departments: ["civil", "aiml"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Python, TensorFlow (Keras), Pandas, NumPy, scikit-learn, Matplotlib",
    creators: "GitHub: Paschal5000",
    institution: "University of Nigeria, Nsukka",
    originalDepartment: "Civil Engineering (final-year undergraduate project)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/Paschal5000/Beam-dynamics-surrogate-model",
    notes: "Stated by the source as a final-year undergraduate Civil Engineering project at the University of Nigeria, Nsukka. Tagged for Civil Engineering and AI & ML because the subject is a machine-learning surrogate for structural analysis. The repository does not state an academic year.",
    sortOrder: 23,
  },
  {
    title: "Bridge Analysis and Factor of Safety Calculation",
    summary:
      "MATLAB structural analysis of a bridge under train loading for a civil engineering course project, computing shear-force and bending-moment diagrams and factors of safety for tension, compression, shear, glue and buckling failure modes.",
    departments: ["civil"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "MATLAB, structural analysis (SFD/BMD), factor of safety evaluation",
    creators: "Mani Majd, Charlie Martinez and Shreyaj Pal Choundry",
    institution: "University of Toronto",
    originalDepartment: "Civil Engineering (CIV102 course project)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/ManiMajd89/Bridge-Analysis",
    notes: "Completed as part of the CIV102 Civil Engineering Bridge Project at the University of Toronto. The repository does not state an academic year.",
    sortOrder: 24,
  },
  {
    title: "Predictive Rainwater Harvesting Optimization System",
    summary:
      "Water-management framework for a large residential complex that couples machine-learning rainfall forecasting with mixed-integer optimisation of low-flow fixtures, evaluating Net Zero Water feasibility for a Pune case study.",
    departments: ["civil"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Python, Linear Regression forecasting, MILP optimisation, water mass-balance simulation",
    creators: "GitHub: Joydrip",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/Joydrip/Predictive-Rainwater-Harvesting-Optimization-System",
    notes: "Case study site stated as a mixed-use residential complex in Pimpri Chinchwad, Pune, using meteorological data from 2015–2024. The repository does not state an academic year or institution.",
    sortOrder: 25,
  },

  /* ------------- Mechanical Engineering ------------- */
  {
    title: "Design, Construction and Performance Analysis of a Pelton Hydraulic Turbine",
    summary:
      "Design, manufacture and testing of a Pelton turbine for small-scale sustainable electricity generation, with CAD modelling, simulation and a working prototype that generated electricity.",
    departments: ["mechanical"],
    academicYear: "2023–24",
    technologies: "SolidWorks, Ansys, 3D printing",
    institution: "LAB University of Applied Sciences",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/alamin0010/Pelton-turbine",
    notes: "Stated by the source as a design and manufacturing project; the repository reports the academic year as 2023/2024.",
    sortOrder: 26,
  },
  {
    title: "Autonomous Mobile Robot (AMR)",
    summary:
      "An autonomous indoor robot that scans its environment with a 360° LiDAR and performs SLAM mapping and navigation using ROS 2 on a Raspberry Pi with ESP32 firmware.",
    departments: ["mechanical"],
    academicYear: "2025–26",
    technologies: "ROS 2, LiDAR (RP LiDAR A1), Raspberry Pi, ESP32, micro-ROS, SLAM Toolbox, Nav2",
    creators: "parv2031",
    originalDepartment: "Mechanical Engineering",
    status: "In Progress",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/parv2031/AutonomousMobileRobot",
    notes: "The repository header states “Department of Mechanical Engineering | Academic Year 2025–2026” and its status section lists further development and testing work, so it is shown as In Progress.",
    sortOrder: 27,
  },
  {
    title: "Solar-Assisted Hollow Cylinder Paddy Dryer",
    summary:
      "Preliminary design study for a solar-assisted hollow cylinder paddy dryer, with sizing calculations, a Python sizing script and documented design decisions for the annular drying bed and airflow — no prototype has been built yet.",
    departments: ["mechanical"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Thermal design calculations, Python sizing script",
    creators: "Parth Pariwandh",
    institution: "Jadavpur University",
    originalDepartment: "Mechanical Engineering (major project, semester 7)",
    status: "Preliminary Design",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/parthpariwandh/Solar-Assisted-Hollow-Cylinder-Paddy-Dryer",
    notes: "Major project (semester 7) at the Department of Mechanical Engineering, Jadavpur University, under Prof. Dulal Krishna Mandal. The source explicitly states it is a preliminary design: no prototype has been built and no drying rate measured. The repository does not state an academic year.",
    sortOrder: 28,
  },
  {
    title: "TPMS Generator and Analysis Tool",
    summary:
      "Final-year mechanical engineering tool that generates and optimises TPMS lattice scaffolds (Gyroid, Schwarz, Diamond and more) for orthopaedic implants, automating design iterations between nTop and Ansys Mechanical via Python.",
    departments: ["mechanical"],
    academicYear: "2024–25",
    technologies: "Python, nTop Automate, Ansys Mechanical (PyMAPDL), secant-method optimisation",
    creators: "Zhe-Wei Kho",
    institution: "University of Sheffield",
    originalDepartment: "Mechanical Engineering (final-year dissertation)",
    sourceLabel: "External Academic Project Reference",
    sourceUrl: "https://github.com/zhewei-k/tpms-generator",
    notes: "Initially developed under the University of Sheffield's SURE 2024 undergraduate research scheme (July–August 2024) and completed September 2024 – May 2025 as the author's dissertation, as stated in the README.",
    sortOrder: 29,
  },

  /* ------------- RVITM Student Project References ------------- */
  {
    title: "eBPF-Based Intelligent Infrastructure Observability & Security Platform",
    summary:
      "A Linux infrastructure monitoring and security platform that uses eBPF to collect kernel-level process telemetry, with event parsing and correlation, security and behavioural anomaly detection, incident intelligence, Prometheus metrics, Grafana dashboards and Kubernetes deployment.",
    departments: ["cse"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "eBPF, libbpf, C, Python, Docker, Kubernetes, Prometheus, Grafana, Node Exporter, Linux",
    creators: "M N Monisha",
    institution: "RV Institute of Technology and Management, Bangalore",
    originalDepartment: "Computer Science Engineering",
    sourceLabel: "RVITM Student Project Reference",
    sourceUrl: "https://github.com/rvitmonisha/ebpf-infrastructure-intelligence",
    notes: "RVITM student reference — the README's author section states Computer Science Engineering at RV Institute of Technology and Management, Bangalore. The repository does not state an academic year.",
    sortOrder: 30,
  },
  {
    title: "Adoptive Course Recommendation System",
    summary:
      "A research-paper-based course recommendation system developed as a final-year MCA project, pairing a React web frontend with a Flask backend that serves LightGBM-based course recommendations, feedback-driven re-ranking, JWT-secured APIs and a MongoDB course store.",
    departments: ["mca"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "React, Vite, Tailwind CSS, Radix UI, Flask, MongoDB, JWT, LightGBM, scikit-learn, pandas",
    creators: "GitHub: jayasurya-ms",
    institution: "RVITM (stated on the author's GitHub profile)",
    originalDepartment: "MCA (final-year project, per the repository description)",
    sourceLabel: "RVITM Student Project Reference",
    sourceUrl: "https://github.com/jayasurya-ms/E-course-recommendation-system",
    notes: "RVITM student reference — the repository description states it is the author's final-year MCA project, research-paper based, and the author's GitHub profile states \"MCA at RVITM\". Classified under MCA / Other Computing, not as a CSE undergraduate project. The repository does not state an academic year.",
    sortOrder: 31,
  },
  {
    title: "Bluetooth-Controlled RC Car",
    summary:
      "A Bluetooth-controlled robotic car built on an Arduino Uno with an L298N motor driver and HC-05 module: single-character commands (forward, backward, left, right, diagonals and stop) arrive over SoftwareSerial from a phone Bluetooth-controller app, with PWM speed control and a status LED.",
    departments: ["ece"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Arduino Uno, L298N motor driver, HC-05 Bluetooth, SoftwareSerial, PWM, DC gear motors",
    creators: "Suman R N",
    institution: "RV Institute of Technology and Management (author's GitHub profile)",
    originalDepartment: "Electronics and Communication Engineering (author's GitHub profile)",
    sourceLabel: "RVITM Student Project Reference",
    sourceUrl: "https://github.com/SumanRN74/Bluetooth_Controlled_RC_Car",
    notes: "RVITM student reference — the author's public GitHub profile identifies him as a final-year ECE student at RV Institute of Technology and Management. The RC_Car.ino sketch and README were inspected; the repository does not state an academic year.",
    sortOrder: 32,
  },
  {
    title: "Line Following Robot",
    summary:
      "An Arduino-based black line follower: readings from left and right IR sensors (analog pins A0/A1) steer two motor groups through an L298N driver, with PWM speed control and a documented circuit diagram.",
    departments: ["ece"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Arduino Uno, L298N motor driver, IR sensors, PWM, DC gear motors",
    creators: "Suman R N",
    institution: "RV Institute of Technology and Management (author's GitHub profile)",
    originalDepartment: "Electronics and Communication Engineering (author's GitHub profile)",
    sourceLabel: "RVITM Student Project Reference",
    sourceUrl: "https://github.com/SumanRN74/Line_Following_Robot",
    notes: "RVITM student reference — the author's public GitHub profile identifies him as a final-year ECE student at RV Institute of Technology and Management. The Line_following.ino sketch and README were inspected; the repository does not state an academic year.",
    sortOrder: 33,
  },
  {
    title: "Smart Home Automation",
    summary:
      "Four-relay home automation on an ESP8266 NodeMCU with Arduino IoT Cloud: appliances can be switched from the cloud dashboard, through Google Assistant voice commands, or with manual wall switches that keep working without internet — the sketch includes code-based debouncing and a Wi-Fi status LED.",
    departments: ["ece"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "ESP8266 NodeMCU, Arduino IoT Cloud (CloudSwitch), 4-channel relay, Google Assistant, manual wall switches",
    creators: "Suman R N",
    institution: "RV Institute of Technology and Management (author's GitHub profile)",
    originalDepartment: "Electronics and Communication Engineering (author's GitHub profile)",
    sourceLabel: "RVITM Student Project Reference",
    sourceUrl: "https://github.com/SumanRN74/Smart_Home_Automation",
    notes: "RVITM student reference — the author's public GitHub profile identifies him as a final-year ECE student at RV Institute of Technology and Management. The Home_Automation.ino sketch was inspected and implements the Arduino IoT Cloud CloudSwitch variables, four active-low relays, manual-switch fallback and debouncing described in the README. The repository does not state an academic year.",
    sortOrder: 34,
  },
  {
    title: "Smart Sumo Robot",
    summary:
      "An autonomous robo-sumo robot on an Arduino Uno that reads an HC-SR04 ultrasonic sensor to detect opponents within 50 cm and drive forward to push them out of the ring, using a rotate-and-advance search strategy when no opponent is in range.",
    departments: ["ece"],
    academicYear: YEAR_NOT_SPECIFIED,
    status: "3rd Place — Robo Sumo, Robofiesta 2024",
    technologies: "Arduino Uno, L298N motor driver, HC-SR04 ultrasonic sensor, DC geared motors, PWM",
    creators: "Suman R N",
    institution: "RV Institute of Technology and Management (author's GitHub profile)",
    originalDepartment: "ECE / Robotics (author's GitHub profile)",
    sourceLabel: "RVITM Student Project Reference",
    sourceUrl: "https://github.com/SumanRN74/Smart_sumo_Robot",
    notes: "RVITM student reference — the author's public GitHub profile identifies him as a final-year ECE student at RV Institute of Technology and Management. The README reports a 3rd-place finish in the Robo Sumo main event at Robofiesta 2024 (R V Institute of Technology and Management), with the certificate included in the repository. The robo_sumo.ino sketch was inspected; the repository does not state an academic year.",
    sortOrder: 35,
  },
  {
    title: "AI Game Referee — Rock-Paper-Scissors-Plus",
    summary:
      "A conversational AI game referee built with Google ADK: a tool-based architecture separates intent understanding, pure rule-based round resolution and persistent game-state management, with best-of-three scoring, a one-bomb-per-player constraint and graceful invalid-input handling in a CLI interface.",
    departments: ["mca", "aiml"],
    academicYear: YEAR_NOT_SPECIFIED,
    technologies: "Python, Google ADK, CLI",
    creators: "Suman R N",
    institution: "RV Institute of Technology and Management (author's GitHub profile)",
    sourceLabel: "Cross-disciplinary Reference",
    sourceUrl: "https://github.com/SumanRN74/AI-Game-Referee---Rock-Paper-Scissors-Plus",
    notes: "Cross-disciplinary reference — presented under Computing / AI although the author's GitHub profile identifies him as an ECE student at RV Institute of Technology and Management. The game_referee.py source was inspected: rule validation and state management only — the repository does not use a machine-learning model. No academic year is stated.",
    sortOrder: 36,
  },

  /* ------------- RVITM Hackathon Project References ------------- */
  {
    title: "KrishiMitra — Agricultural Support Platform",
    summary:
      "A digital agricultural support platform built at a hackathon: ML-based crop recommendations, weather-based farming advice, irrigation and pesticide scheduling, an inbuilt crop marketplace and a phone-based interface for farmers without smartphones.",
    departments: ["interdisciplinary"],
    academicYear: YEAR_NOT_SPECIFIED,
    eventYear: "2025",
    technologies: "React, Tailwind CSS, Node.js, Express, MongoDB, Twilio, Python, FastAPI, scikit-learn, Ngrok",
    creators: "GG Coders (team), FantomCode 2025",
    institution: "FantomCode 2025 — hackathon organized by RV Institute of Technology & Management (RVITM), Bengaluru",
    sourceLabel: "RVITM Hackathon Project Reference",
    sourceUrl: "https://github.com/FantomCode25/GG_Coders",
    notes: "RVITM-hosted hackathon reference — the README names team GG_Coders at FantomCode 2025 (4th edition, dated 11/04/2025), and the FantomCode25 GitHub organisation states the hackathon is organized by RV Institute of Technology & Management, Bengaluru (Round 2 hosted at RVITM). A participant copy of the project is also available at https://github.com/gouravanirudh05/Krishi-Mitra. Not a regular RVITM department submission; no academic year is stated.",
    sortOrder: 37,
  },
  {
    title: "Smart Traffic Controlling System using Radars and RFIDs",
    summary:
      "An Arduino-based traffic management prototype that controls signals according to traffic density and gives priority to emergency vehicles such as ambulances, using LEDs, an ultrasonic sensor and an RFID reader with tags.",
    departments: ["interdisciplinary"],
    academicYear: YEAR_NOT_SPECIFIED,
    eventYear: "2022",
    technologies: "Arduino, LEDs, ultrasonic sensor, RFID reader and tag",
    creators: "GitHub: shankhr",
    sourceLabel: "RVITM Hackathon Project Reference",
    sourceUrl: "https://github.com/shankhr/FC58_Cyborg",
    notes: "RVITM hackathon project reference — the author's public GitHub profile lists FC58_Cyborg as an \"RVITM Fantomcode Hackathon 2022\" project (event year 2022). Presented as a hackathon reference, not an officially verified departmental submission. The repository does not state an academic year.",
    sortOrder: 38,
  },
];

async function main() {
  for (const p of PROJECTS) {
    const data = {
      title: p.title,
      summary: p.summary,
      departmentsJson: JSON.stringify(p.departments),
      academicYear: p.academicYear,
      technologies: p.technologies ?? "",
      creators: p.creators ?? null,
      institution: p.institution ?? null,
      originalDepartment: p.originalDepartment ?? null,
      status: p.status ?? null,
      eventYear: p.eventYear ?? null,
      verificationStatus: p.verificationStatus ?? "VERIFIED",
      sourceLabel: p.sourceLabel,
      sourceUrl: p.sourceUrl,
      notes: p.notes ?? null,
      sortOrder: p.sortOrder,
    };
    await db.archiveProject.upsert({
      where: { title: p.title },
      create: data,
      update: data,
    });
    console.log(`seeded: ${p.title} [${p.departments.join(", ")}] · ${p.academicYear}`);
  }
  const total = await db.archiveProject.count();
  console.log(`\nArchive projects in database: ${total}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
