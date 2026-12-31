#!/usr/bin/env python3
"""Generate CampusShelf Revision Sheet PDFs (original CampusShelf content,
compiled from verified VTU syllabus topics — clearly labelled, never passed
off as official VTU handbooks). Output: public/revision-sheets/<scheme>/<code>.pdf
"""
import fitz, os

OUT = "/home/z/my-project/public/revision-sheets"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

SHEETS = [
 {
  "code": "BCS301", "scheme": "2022 Scheme", "sem": 3, "title": "Mathematics for Computer Science",
  "programmes": ["CSE", "ISE", "AI & ML", "AI & Data Science"], "module": "Modules 1-4",
  "items": [
   ["Characteristic equation (n x n matrix A)", "det(A - λI) = 0", "λ = eigenvalue, I = identity matrix", "-"],
   ["Eigenvalues of 2x2 matrix", "λ² − (tr A)λ + det A = 0", "tr A = a+d, det A = ad − bc", "-"],
   ["Cayley-Hamilton theorem", "A satisfies its characteristic equation: Aⁿ + c₁Aⁿ⁻¹ + … + cₙI = 0", "cᵢ = coefficients of characteristic polynomial", "-"],
   ["Rank by normal form", "rank(A) = number of non-zero rows in row echelon form", "-", "integer"],
   ["Consistency of AX = B", "consistent ⇔ rank(A) = rank([A|B]); unique if rank = n", "n = number of unknowns", "-"],
   ["Cosine rule (direction cosines)", "l² + m² + n² = 1", "l, m, n = direction cosines", "-"],
   ["Cauchy-Riemann equations", "∂u/∂x = ∂v/∂y,  ∂u/∂y = −∂v/∂x", "f(z) = u + iv analytic", "-"],
   ["Cauchy's integral formula", "f(z₀) = (1/2πi) ∮ f(z)/(z − z₀) dz", "C closed contour enclosing z₀", "-"],
   ["Taylor series of f(z) about z₀", "f(z) = Σ fⁿ(z₀)(z − z₀)ⁿ/n!", "|z − z₀| < radius of convergence", "-"],
   ["Residue theorem", "∮ f(z) dz = 2πi Σ Res(f, zₖ)", "zₖ = poles inside C", "-"],
   ["Bayes' theorem", "P(Aᵢ|B) = P(B|Aᵢ)P(Aᵢ) / Σⱼ P(B|Aⱼ)P(Aⱼ)", "Aᵢ partition of sample space", "-"],
   ["Binomial distribution", "P(X = r) = C(n, r) pʳ (1−p)ⁿ⁻ʳ;  mean np, variance np(1−p)", "n trials, p success probability", "-"],
   ["Poisson distribution", "P(X = r) = e^(−λ) λʳ / r!;  mean = variance = λ", "λ = mean rate", "-"],
   ["Normal distribution", "f(x) = (1/(σ√(2π))) e^(−(x−μ)²/(2σ²))", "μ mean, σ standard deviation", "-"],
   ["Graph: Euler formula (planar)", "v − e + r = 2", "v vertices, e edges, r regions", "-"],
   ["Handshaking lemma", "Σ deg(vᵢ) = 2e", "degree sum equals twice the edge count", "-"],
  ],
 },
 {
  "code": "BCS405A", "scheme": "2022 Scheme", "sem": 4, "title": "Discrete Mathematical Structures",
  "programmes": ["CSE", "ISE", "AI & ML", "AI & Data Science"], "module": "Modules 1-4",
  "items": [
   ["Number of relations from A to B", "|A×B| = |A|·|B|; possible relations = 2^(|A|·|B|)", "-", "-"],
   ["Number of symmetric relations on n-set", "2^(n(n+1)/2)", "n = |A|", "-"],
   ["Transitive closure", "R⁺ = R ∪ R² ∪ R³ ∪ … (Warshall: O(n³))", "-", "-"],
   ["Inclusion-exclusion (2 sets)", "|A ∪ B| = |A| + |B| − |A ∩ B|", "|X| = cardinality", "count"],
   ["Inclusion-exclusion (3 sets)", "|A∪B∪C| = Σ|A| − Σ|A∩B| + |A∩B∩C|", "-", "count"],
   ["Pigeonhole principle", "n items, m boxes, n > m ⇒ some box holds ≥ ⌈n/m⌉ items", "-", "-"],
   ["Permutation", "P(n, r) = n!/(n − r)!", "ordered arrangements", "count"],
   ["Combination", "C(n, r) = n!/(r!(n − r)!)", "unordered selections", "count"],
   ["De Morgan's laws", "¬(p ∧ q) ≡ ¬p ∨ ¬q;  ¬(p ∨ q) ≡ ¬p ∧ ¬q", "-", "-"],
   ["Mathematical induction step", "P(1) true ∧ P(k) ⇒ P(k+1) ⇒ ∀n P(n)", "-", "-"],
   ["Linear homogeneous recurrence", "aₙ = c₁aₙ₋₁ + c₂aₙ₋₂ ⇒ roots r₁, r₂ of r² = c₁r + c₂ give aₙ = Ar₁ⁿ + Br₂ⁿ", "-", "-"],
   ["Generating function", "G(x) = a₀ + a₁x + a₂x² + … encodes the sequence {aₙ}", "-", "-"],
   ["Euler path criterion", "connected multigraph has Euler path ⇔ exactly 0 or 2 odd-degree vertices", "-", "-"],
   ["Euler circuit criterion", "Euler circuit ⇔ every vertex has even degree", "-", "-"],
   ["Chromatic number bound", "χ(G) ≤ Δ(G) + 1", "Δ = maximum degree", "-"],
   ["Tree edge count", "a tree with n vertices has exactly n − 1 edges", "-", "edges"],
  ],
 },
 {
  "code": "BCS304", "scheme": "2022 Scheme", "sem": 3, "title": "Data Structures and Applications — Complexity & Analysis Reference",
  "programmes": ["CSE", "ISE", "AI & ML", "AI & Data Science"], "module": "All modules",
  "items": [
   ["Array address (row-major)", "Loc(A[i][j]) = base + w(n·(i−LB₁) + (j−LB₂))", "w element size, n columns, LB lower bound", "bytes"],
   ["Array address (column-major)", "Loc(A[i][j]) = base + w(m·(j−LB₂) + (i−LB₁))", "m rows", "bytes"],
   ["Linear search", "best Ω(1); average n/2; worst O(n)", "n elements", "comparisons"],
   ["Binary search", "worst ⌊log₂ n⌋ + 1 ⇒ O(log n); needs sorted input", "-", "comparisons"],
   ["Bubble / selection / insertion sort", "worst & avg O(n²); insertion best O(n) (sorted input); space O(1)", "-", "-"],
   ["Merge sort", "T(n) = 2T(n/2) + n ⇒ Θ(n log n) all cases; space O(n)", "-", "-"],
   ["Quick sort", "best/avg Θ(n log n); worst O(n²) (bad pivot); stack O(log n)", "-", "-"],
   ["Heap operations", "build-heap O(n); insert/extract O(log n); heapsort Θ(n log n)", "-", "-"],
   ["Linked list operations", "search O(n); head insert O(1); positional insert O(n)", "-", "-"],
   ["Circular queue", "full: (rear+1) mod N = front; empty: front = rear", "N capacity", "-"],
   ["Binary tree properties", "level i max nodes 2^(i−1); height h max nodes 2^h − 1", "h height", "nodes"],
   ["BST operations", "search/insert/delete avg O(log n); worst O(n) skewed", "n nodes", "-"],
   ["AVL balance factor", "BF = height(left) − height(right) ∈ {−1, 0, 1}; rotations restore", "-", "-"],
   ["Graph BFS / DFS", "adjacency list O(V+E); adjacency matrix O(V²)", "V vertices, E edges", "-"],
   ["Dijkstra (single source)", "O(V²) with matrix; O((V+E)logV) with heap; non-negative weights", "-", "-"],
   ["Hashing (chaining)", "load factor α = n/m; expected search ≈ 1 + α/2", "n keys, m slots", "-"],
  ],
 },
 {
  "code": "BCS303", "scheme": "2022 Scheme", "sem": 3, "title": "Operating Systems — Quantitative Reference",
  "programmes": ["CSE", "ISE", "AI & ML", "AI & Data Science"], "module": "All modules",
  "items": [
   ["CPU utilization", "U = CPU busy time / total time = λX", "λ arrival rate, X mean service", "fraction"],
   ["Throughput", "X = 1/S", "S mean service time", "jobs/time"],
   ["Turnaround time", "TTR = completion time − arrival time", "-", "time units"],
   ["Waiting time", "TW = TTR − burst time", "-", "time units"],
   ["Response time", "first dispatch − arrival", "-", "time units"],
   ["FCFS behaviour", "convoy effect: short jobs wait behind long bursts", "-", "-"],
   ["SJF / SRTF rule", "pick smallest remaining burst ⇒ optimal average waiting time", "-", "-"],
   ["Round Robin quantum", "TQ too small ⇒ context-switch overhead; too large ⇒ FCFS", "TQ time quantum", "-"],
   ["Aging (priority scheduling)", "priority += f(waiting time) prevents starvation", "-", "-"],
   ["Effective access time (paging)", "EAT = α·ma + (1−α)·(fault service + ma)", "α hit ratio, ma memory access", "ns"],
   ["Page fault rate", "p = faults/accesses; EAT = (1−p)·ma + p·(fault service + ma)", "-", "fraction"],
   ["TLB hit effect", "EAT = ε + δ(ma + penalty) + (1−δ)·ma", "ε TLB lookup, δ miss ratio", "ns"],
   ["Belady's anomaly", "FIFO faults can rise with more frames; LRU/OPT never", "-", "-"],
   ["Thrashing", "Σ working sets > frames ⇒ utilization collapses", "-", "-"],
   ["Disk access time", "T = seek + rotational latency (½ revolution) + transfer", "r rpm", "ms"],
   ["Little's law", "L = λW", "L jobs in system, W mean residence", "-"],
  ],
 },
 {
  "code": "BEC304", "scheme": "2022 Scheme", "sem": 3, "title": "Network Analysis",
  "programmes": ["ECE"], "module": "Modules 1-4",
  "items": [
   ["Ohm's law", "V = I R", "V volts, I amperes, R ohms", "V"],
   ["Series resistance", "R_eq = R₁ + R₂ + … + Rₙ", "-", "Ω"],
   ["Parallel resistance", "1/R_eq = Σ 1/Rᵢ; two: R_eq = R₁R₂/(R₁+R₂)", "-", "Ω"],
   ["Kirchhoff current law", "Σ I entering = Σ I leaving (node)", "-", "A"],
   ["Kirchhoff voltage law", "Σ V around any loop = 0", "-", "V"],
   ["Voltage divider", "Vₓ = V_s·Rₓ/(Rₓ + R_rest)", "-", "V"],
   ["Current divider (2 branches)", "I₁ = I_s·R₂/(R₁ + R₂)", "-", "A"],
   ["Thevenin equivalent", "V_th = open-circuit voltage; R_th = resistance with sources killed", "-", "V, Ω"],
   ["Norton equivalent", "I_N = short-circuit current; R_N = R_th", "-", "A, Ω"],
   ["Maximum power transfer", "R_L = R_th ⇒ P_max = V_th²/(4R_th)", "-", "W"],
   ["Capacitive reactance", "X_C = 1/(ωC) = 1/(2πfC)", "f Hz, C farads", "Ω"],
   ["Inductive reactance", "X_L = ωL = 2πfL", "L henrys", "Ω"],
   ["Series RLC impedance", "Z = R + j(X_L − X_C); |Z| = √(R² + (X_L−X_C)²)", "-", "Ω"],
   ["Resonant frequency", "f₀ = 1/(2π√(LC))", "-", "Hz"],
   ["Q factor & bandwidth", "Q = ω₀L/R = 1/(ω₀CR); BW = f₀/Q", "-", "Hz"],
   ["RMS & form factor", "V_rms = V_m/√2; form factor = 1.11 (sine)", "-", "V"],
   ["Power triangle", "P = VI cos φ (W); Q = VI sin φ (VAR); S = VI (VA)", "φ phase angle", "W"],
  ],
 },
 {
  "code": "BEC403", "scheme": "2022 Scheme", "sem": 4, "title": "Control Systems",
  "programmes": ["ECE"], "module": "Modules 1-4",
  "items": [
   ["Transfer function", "G(s) = C(s)/R(s), zero initial conditions", "s Laplace variable", "-"],
   ["Standard 2nd-order system", "G(s) = ωₙ²/(s² + 2ζωₙs + ωₙ²)", "ωₙ natural freq, ζ damping", "-"],
   ["Damping cases", "ζ=0 undamped; 0<ζ<1 underdamped; ζ=1 critical; ζ>1 overdamped", "-", "-"],
   ["Damped frequency", "ω_d = ωₙ√(1 − ζ²)  (ζ<1)", "-", "rad/s"],
   ["Percent overshoot", "M_p = e^(−πζ/√(1−ζ²)) × 100 %", "-", "%"],
   ["Settling time (2%)", "t_s ≈ 4/(ζωₙ)", "-", "s"],
   ["Peak time", "t_p = π/ω_d", "-", "s"],
   ["Rise time", "t_r = (π − θ)/ω_d; θ = tan⁻¹(√(1−ζ²)/ζ)", "-", "s"],
   ["Final value theorem", "lim(t→∞) c(t) = lim(s→0) sC(s)", "poles in LHP", "-"],
   ["Stability", "all roots of 1 + G(s)H(s) = 0 in left half-plane ⇒ stable", "-", "-"],
   ["Routh criterion", "sign changes in first column = number of RHP roots", "-", "-"],
   ["Steady-state error (type)", "step: e_ss = 1/(1+K_p); ramp: e_ss = 1/K_v", "K_p, K_v constants", "-"],
   ["Root locus asymptotes", "n−m branches to ∞ at angles (2k+1)180°/(n−m)", "n poles, m zeros", "degrees"],
   ["Gain margin (Bode)", "GM = −20 log|G(jω_pc)| at phase −180° crossover", "-", "dB"],
   ["Phase margin", "PM = 180° + ∠G(jω_gc) at gain crossover", "-", "degrees"],
  ],
 },
 {
  "code": "BEE302", "scheme": "2022 Scheme", "sem": 3, "title": "Electric Circuit Analysis",
  "programmes": ["EEE"], "module": "Modules 1-4",
  "items": [
   ["Ohm's law & power", "V = IR; P = VI = I²R = V²/R", "-", "V, W"],
   ["Series / parallel R", "series ΣR; parallel 1/R_eq = Σ1/Rᵢ", "-", "Ω"],
   ["KCL / KVL", "ΣI at node = 0; ΣV in loop = 0", "-", "A, V"],
   ["Mesh analysis", "ΣR_mesh·I_mesh − Σmutual = ΣEMF", "-", "A"],
   ["Nodal analysis", "ΣG_nk·V_k = ΣI_sources; G = 1/R", "G conductance", "V"],
   ["Superposition", "response = Σ responses due to each source alone", "-", "-"],
   ["Thevenin / Norton", "V_th = V_oc; I_N = I_sc; R_th with sources deactivated", "-", "V, A, Ω"],
   ["Maximum power transfer", "R_L = R_th ⇒ P_max = V_th²/(4R_th)", "-", "W"],
   ["RLC impedance", "Z = R + j(ωL − 1/ωC); θ = tan⁻¹((X_L−X_C)/R)", "-", "Ω"],
   ["Admittance", "Y = 1/Z = G + jB; B = (X_C − X_L)/|Z|²", "-", "S"],
   ["Resonance", "f₀ = 1/(2π√LC); Q = √(L/C)/R (series); BW = f₀/Q", "-", "Hz"],
   ["RMS & average (sine)", "V_rms = 0.707V_m; V_avg = 0.637V_m; form factor 1.11", "-", "V"],
   ["AC power triangle", "S = VI (VA); P = VI cos φ (W); Q = VI sin φ (VAR)", "-", "VA"],
   ["Three-phase power", "P = √3 V_L I_L cos φ; star: I_L = I_ph; delta: I_L = √3 I_ph", "-", "W"],
   ["RL transients", "i(t) = I₀e^(−Rt/L); τ = L/R", "-", "s"],
   ["RC transients", "v(t) = V₀e^(−t/RC); τ = RC", "-", "s"],
  ],
 },
 {
  "code": "BME304", "scheme": "2022 Scheme", "sem": 3, "title": "Basic Thermodynamics",
  "programmes": ["Mechanical"], "module": "Modules 1-4",
  "items": [
   ["Ideal gas equation", "pV = mRT = nR̄T", "p Pa, V m³, T K", "J"],
   ["First law (closed system)", "Q = ΔU + W", "Q heat, U internal energy, W work", "J"],
   ["First law (steady flow)", "Q̇ − Ẇ = ṁ(h₂ − h₁) + ΔKE + ΔPE", "h = u + pv enthalpy", "W"],
   ["Specific heats (ideal gas)", "Δu = c_vΔT; Δh = c_pΔT; c_p − c_v = R", "-", "J/kg"],
   ["Specific heat ratio", "γ = c_p/c_v (air ≈ 1.4)", "-", "-"],
   ["Isothermal work", "W = p₁V₁ ln(V₂/V₁)", "-", "J"],
   ["Adiabatic relations", "pV^γ = const; T₁V₁^(γ−1) = T₂V₂^(γ−1); W = (p₁V₁−p₂V₂)/(γ−1)", "-", "J"],
   ["Polytropic process", "pVⁿ = const; W = (p₁V₁−p₂V₂)/(n−1)", "n index", "J"],
   ["Entropy change (ideal gas)", "Δs = c_p ln(T₂/T₁) − R ln(p₂/p₁)", "-", "J/kg·K"],
   ["Kelvin-Planck statement", "no cyclic device converts all heat from one reservoir into work", "-", "-"],
   ["Carnot efficiency", "η = 1 − T_L/T_H", "T kelvin", "-"],
   ["COP", "ref: T_L/(T_H−T_L); heat pump: T_H/(T_H−T_L)", "-", "-"],
   ["Clausius inequality", "∮ δQ/T ≤ 0; S_gen ≥ 0", "-", "J/K"],
   ["Availability (exergy)", "ψ = (h − h₀) − T₀(s − s₀) + V²/2 + gz", "T₀ dead state", "J/kg"],
   ["Cycle efficiency", "η = W_net/Q_in", "-", "-"],
  ],
 },
 {
  "code": "BME403", "scheme": "2022 Scheme", "sem": 4, "title": "Fluid Mechanics — Key Relations",
  "programmes": ["Mechanical"], "module": "Modules 1-3",
  "items": [
   ["Continuity", "A₁V₁ = A₂V₂; ṁ = ρAV", "A area, V velocity, ρ density", "m³/s"],
   ["Bernoulli's equation", "p/ρg + V²/2g + z = constant (ideal, along streamline)", "-", "m head"],
   ["Hydrostatic pressure", "p = ρgh", "h depth", "Pa"],
   ["Manometer differential", "Δp = (ρ_m − ρ)gh", "ρ_m manometric density", "Pa"],
   ["Reynolds number", "Re = ρVD/μ = VD/ν; pipe: laminar <2000, turbulent >4000", "-", "-"],
   ["Darcy-Weisbach friction", "h_f = f(L/D)(V²/2g)", "f friction factor", "m"],
   ["Minor losses", "h_m = KV²/2g; sudden expansion K = (1 − A₁/A₂)²", "K loss coeff", "m"],
   ["Hagen-Poiseuille (laminar)", "Q = πD⁴Δp/(128μL)", "L length", "m³/s"],
   ["Venturi / orifice flow", "Q = C_dA√(2Δp/ρ)", "C_d discharge coeff", "m³/s"],
   ["Pitot tube", "V = √(2(p₀ − p)/ρ) = √(2gΔh)", "-", "m/s"],
   ["Boundary layer (laminar plate)", "δ ≈ 5x/√(Re_x)", "x distance", "m"],
   ["Drag force", "F_D = C_D·½ρV²A", "C_D coefficient", "N"],
   ["Buoyancy", "F_B = ρ_fluid·g·V_displaced", "-", "N"],
   ["Euler head (centrifugal pump)", "H_e = u₂V_w2/g", "u₂ blade speed", "m"],
   ["Manometric efficiency", "η_man = gH_m/(u₂V_w2)", "-", "-"],
   ["Specific speed (pump)", "N_s = N√Q/H^(3/4)", "N rpm", "-"],
  ],
 },
 {
  "code": "BCV301", "scheme": "2022 Scheme", "sem": 3, "title": "Strength of Materials",
  "programmes": ["Civil"], "module": "Modules 1-4",
  "items": [
   ["Axial stress", "σ = P/A", "P load, A area", "N/mm²"],
   ["Hooke's law", "ε = δL/L; σ = Eε (elastic)", "E Young's modulus", "-"],
   ["Poisson's ratio", "μ = −lateral/longitudinal strain", "-", "-"],
   ["Elongation (prismatic)", "δL = PL/(AE)", "-", "mm"],
   ["Varying section bar", "δL = Σ PᵢLᵢ/(AᵢEᵢ)", "-", "mm"],
   ["Self-weight elongation", "δ = γL²/(2E)", "γ unit weight", "mm"],
   ["Shear stress (beam)", "τ_max = 1.5·V_avg (rectangle)", "-", "N/mm²"],
   ["Torsion equation", "T/J = τ/r = Gθ/L; J = πD⁴/32 (solid)", "-", "N·mm"],
   ["Torsional stiffness", "T/θ = GJ/L", "-", "N·mm/rad"],
   ["Bending equation", "M/I = σ/y = E/R", "I second moment", "N·mm"],
   ["Section modulus", "Z = I/y_max; rect bd²/6; circle πD³/32; σ_max = M/Z", "-", "mm³"],
   ["Moment of inertia (rect)", "I_xx = bd³/12; I_yy = db³/12", "-", "mm⁴"],
   ["Cantilever point load (end)", "δ = PL³/(3EI); θ = PL²/(2EI)", "-", "mm, rad"],
   ["SSB central point load", "δ = PL³/(48EI)", "-", "mm"],
   ["SSB with UDL", "δ = 5wL⁴/(384EI)", "w UDL", "mm"],
   ["Principal stresses", "σ₁,₂ = (σₓ+σ_y)/2 ± √(((σₓ−σ_y)/2)² + τ²)", "-", "N/mm²"],
   ["Maximum shear", "τ_max = (σ₁ − σ₂)/2 at 45° to principal plane", "-", "N/mm²"],
  ],
 },
 {
  "code": "BCIVC103", "scheme": "2022 Scheme", "sem": 1, "title": "Engineering Mechanics (CV Stream)",
  "programmes": ["Civil"], "module": "Modules 1-4",
  "items": [
   ["Resultant of two forces", "R = √(P² + Q² + 2PQ cos θ)", "θ angle between P, Q", "N"],
   ["Direction of resultant", "α = tan⁻¹(Q sin θ/(P + Q cos θ))", "α from P", "degrees"],
   ["Resolution of a force", "F_x = F cos θ; F_y = F sin θ", "-", "N"],
   ["Equilibrium (2D)", "ΣF_x = 0; ΣF_y = 0; ΣM = 0", "-", "-"],
   ["Lami's theorem", "P/sin α = Q/sin β = R/sin γ", "three concurrent forces", "N"],
   ["Moment of a force", "M = F·d (perpendicular distance)", "d arm", "N·m"],
   ["Varignon's theorem", "M_R = Σ M_components (about any point)", "-", "N·m"],
   ["Centroid (composite)", "x̄ = ΣAᵢxᵢ/ΣAᵢ; ȳ = ΣAᵢyᵢ/ΣAᵢ", "-", "mm"],
   ["Standard centroids", "triangle h/3 from base; semicircle 4R/3π from diameter", "-", "mm"],
   ["Moment of inertia", "rect bd³/12; triangle bh³/36; circle πD⁴/64", "-", "mm⁴"],
   ["Parallel axis theorem", "I = I_G + Ah²", "h axis shift", "mm⁴"],
   ["Friction", "F = μN; tan φ = μ", "μ coefficient, φ friction angle", "N"],
   ["Inclined plane (impending)", "P = W(sin α ± μ cos α) (+ up, − down)", "α slope angle", "N"],
   ["Beam reactions (SSB)", "ΣM_A = 0 ⇒ R_B; ΣF_y = 0 ⇒ R_A", "-", "N"],
   ["Method of joints (truss)", "ΣF_x = 0, ΣF_y = 0 at each joint; start at ≤2 unknowns", "-", "N"],
   ["Uniform distributed load", "acts at centroid of its length; W = w·L", "-", "N"],
  ],
 },
 {
  "code": "BAI602", "scheme": "2022 Scheme", "sem": 6, "title": "Machine Learning — I: Mathematics & Metrics Reference",
  "programmes": ["AI & ML"], "module": "Modules 1-4",
  "items": [
   ["Linear hypothesis", "h_θ(x) = θ₀ + θ₁x₁ + … + θₙxₙ", "θ parameters", "-"],
   ["Mean squared error", "J(θ) = (1/2m)Σ(h_θ(x⁽ⁱ⁾) − y⁽ⁱ⁾)²", "m examples", "-"],
   ["Gradient descent", "θⱼ := θⱼ − α·∂J/∂θⱼ", "α learning rate", "-"],
   ["Normal equation", "θ = (XᵀX)⁻¹Xᵀy", "X design matrix", "-"],
   ["Sigmoid", "g(z) = 1/(1 + e^(−z))", "-", "(0,1)"],
   ["Logistic cost", "J = −(1/m)Σ[y log h + (1−y)log(1−h)]", "-", "-"],
   ["Entropy", "H(S) = −Σpᵢ log₂ pᵢ", "pᵢ class probabilities", "bits"],
   ["Information gain", "IG(S,A) = H(S) − Σ(|Sᵥ|/|S|)H(Sᵥ)", "Sᵥ split subsets", "bits"],
   ["Gini index", "Gini = 1 − Σpᵢ²", "-", "-"],
   ["Bayes classifier", "P(C|x) ∝ P(x|C)P(C); choose argmax_C", "-", "-"],
   ["Gaussian NB likelihood", "P(xᵢ|C) = (1/√(2πσ²))e^(−(xᵢ−μ)²/(2σ²))", "μ, σ per class", "-"],
   ["K-NN", "d(x,y) = √(Σ(xᵢ−yᵢ)²); majority vote of k nearest", "-", "-"],
   ["Regularization", "Ridge: J = MSE + λΣθⱼ²; Lasso: + λΣ|θⱼ|", "λ strength", "-"],
   ["Accuracy", "(TP + TN)/(TP + TN + FP + FN)", "-", "fraction"],
   ["Precision / recall / F1", "P = TP/(TP+FP); R = TP/(TP+FN); F1 = 2PR/(P+R)", "-", "fraction"],
   ["Rates", "TPR = R; TNR = TN/(TN+FP); FPR = FP/(FP+TN)", "-", "fraction"],
  ],
 },
 {
  "code": "1BMATCS301", "scheme": "2025 Scheme", "sem": 3, "title": "Probability, Distributions and Statistics (CSE Stream)",
  "programmes": ["CSE", "ISE", "AI & ML", "AI & Data Science"], "module": "Modules 1-4",
  "items": [
   ["Addition rule", "P(A ∪ B) = P(A) + P(B) − P(A ∩ B)", "-", "probability"],
   ["Conditional probability", "P(A|B) = P(A ∩ B)/P(B)", "-", "probability"],
   ["Independence", "P(A ∩ B) = P(A)P(B) ⇔ P(A|B) = P(A)", "-", "probability"],
   ["Total probability", "P(B) = ΣP(B|Aᵢ)P(Aᵢ)", "Aᵢ partition", "probability"],
   ["Bayes' rule", "P(Aᵢ|B) = P(B|Aᵢ)P(Aᵢ)/ΣP(B|Aⱼ)P(Aⱼ)", "-", "probability"],
   ["Binomial distribution", "P(X=r) = C(n,r)pʳqⁿ⁻ʳ; mean np; variance npq", "q = 1−p", "-"],
   ["Poisson distribution", "P(X=r) = e^(−λ)λʳ/r!; mean = variance = λ", "-", "-"],
   ["Exponential distribution", "f(x) = λe^(−λx); mean 1/λ; P(X>t) = e^(−λt)", "-", "-"],
   ["Normal distribution", "f(x) = (1/(σ√2π))e^(−(x−μ)²/(2σ²))", "-", "-"],
   ["Standardization", "Z = (X − μ)/σ; use standard normal tables", "-", "-"],
   ["Normal → binomial approx", "B(n,p) ≈ N(np, npq) when np, nq > 5 (+ continuity correction)", "-", "-"],
   ["Central limit theorem", "σ_X̄ = σ/√n for the sampling distribution of the mean", "-", "-"],
   ["CI (σ known)", "X̄ ± z_(α/2)σ/√n; 95%: z = 1.96", "-", "-"],
   ["t-statistic", "t = (X̄ − μ)/(s/√n), df = n−1", "s sample SD", "-"],
   ["Chi-square goodness of fit", "χ² = Σ(Oᵢ − Eᵢ)²/Eᵢ, df = k−1−m", "O observed, E expected", "-"],
   ["Correlation coefficient", "r = Σ(x−x̄)(y−ȳ)/√(Σ(x−x̄)²Σ(y−ȳ)²)", "|r| ≤ 1", "-"],
   ["Regression line", "b_yx = rσ_y/σ_x; a = ȳ − bx̄", "-", "-"],
  ],
 },
 {
  "code": "1BMATEE301", "scheme": "2025 Scheme", "sem": 3, "title": "Complex Analysis, Transform Techniques and Numerical Methods (EEE Stream)",
  "programmes": ["EEE"], "module": "Modules 1-4",
  "items": [
   ["Cauchy-Riemann equations", "u_x = v_y; u_y = −v_x for f = u + iv", "analytic f", "-"],
   ["Cauchy integral formula", "fⁿ(z₀) = (n!/2πi)∮f(z)/(z−z₀)ⁿ⁺¹dz", "-", "-"],
   ["Residue theorem", "∮f dz = 2πiΣ Res(f, zₖ)", "zₖ poles inside", "-"],
   ["Laplace transform", "F(s) = ∫₀^∞e^(−st)f(t)dt", "-", "-"],
   ["Derivative rule", "L{f'} = sF(s) − f(0); L{f''} = s²F − sf(0) − f'(0)", "-", "-"],
   ["Standard pairs", "L{1}=1/s; L{t}=1/s²; L{e^(at)}=1/(s−a); L{sin ωt}=ω/(s²+ω²)", "-", "-"],
   ["First shifting", "L{e^(at)f(t)} = F(s−a)", "-", "-"],
   ["Convolution", "L{(f∗g)(t)} = F(s)G(s)", "-", "-"],
   ["ODE via Laplace", "transform → solve algebraically in s → invert", "-", "-"],
   ["Laurent series", "f(z) = Σaₙ(z−z₀)ⁿ + Σbₙ(z−z₀)⁻ⁿ; b₁ = residue", "-", "-"],
   ["Newton-Raphson", "xₙ₊₁ = xₙ − f(xₙ)/f'(xₙ)", "-", "-"],
   ["Simpson's 1/3 rule", "∫ ≈ (h/3)[y₀ + 4Σodd + 2Σeven + yₙ], n even", "h step", "-"],
   ["RK4 step", "yₙ₊₁ = yₙ + (k₁ + 2k₂ + 2k₃ + k₄)/6", "kᵢ stage slopes", "-"],
   ["Newton forward differences", "Δyₙ = yₙ₊₁ − yₙ; interpolation P(x) via forward table", "-", "-"],
   ["Gauss elimination", "forward elimination → back substitution; O(n³)", "-", "-"],
   ["Numerical differentiation", "f'(x) ≈ (yₙ₊₁ − yₙ₋₁)/2h (central)", "-", "-"],
  ],
 },
 {
  "code": "1BMATEC301", "scheme": "2025 Scheme", "sem": 3, "title": "Transform Techniques and Optimization Techniques (ECE Stream)",
  "programmes": ["ECE"], "module": "Modules 1-4",
  "items": [
   ["Laplace transform", "F(s) = ∫₀^∞e^(−st)f(t)dt", "-", "-"],
   ["Standard pairs", "L{e^(at)}=1/(s−a); L{sin ωt}=ω/(s²+ω²); L{cos ωt}=s/(s²+ω²)", "-", "-"],
   ["Shifting & scaling", "L{e^(at)f(t)} = F(s−a); L{f(at)} = (1/a)F(s/a)", "-", "-"],
   ["Step & impulse", "L{u(t)} = 1/s; L{δ(t)} = 1; L{δ(t−a)} = e^(−as)", "-", "-"],
   ["Convolution", "L{f∗g} = F(s)G(s)", "-", "-"],
   ["Initial / final value", "f(0⁺) = lim(s→∞)sF(s); f(∞) = lim(s→0)sF(s)", "-", "-"],
   ["Fourier series", "f(t) = a₀/2 + Σ(aₙcos nωt + bₙsin nωt)", "ω = 2π/T", "-"],
   ["Fourier coefficients", "aₙ = (2/T)∫f cos nωt dt; bₙ = (2/T)∫f sin nωt dt", "-", "-"],
   ["Fourier transform", "F(ω) = ∫f(t)e^(−jωt)dt", "-", "-"],
   ["Parseval's identity", "∫|f(t)|²dt = (1/2π)∫|F(ω)|²dω", "-", "-"],
   ["Z-transform", "X(z) = Σx[n]z^(−n); specify ROC", "-", "-"],
   ["LP standard form", "max cᵀx s.t. Ax ≤ b, x ≥ 0", "-", "-"],
   ["LP vertex principle", "optimum occurs at an extreme point of the feasible region", "-", "-"],
   ["Simplex criteria", "enter: most negative Zⱼ−Cⱼ; leave: minimum ratio test", "-", "-"],
   ["Transportation (MODI)", "balance supply/demand; NWC or VAM start; MODI optimality check", "-", "-"],
   ["Hungarian (assignment)", "row/column reduce; cover zeros; optimal when lines = n", "-", "-"],
  ],
 },
 {
  "code": "1BMATCV301", "scheme": "2025 Scheme", "sem": 3, "title": "Probability and Statistics (CV Stream)",
  "programmes": ["Civil"], "module": "Modules 1-4",
  "items": [
   ["Mean (grouped)", "x̄ = Σfᵢxᵢ/Σfᵢ", "fᵢ frequencies", "-"],
   ["Variance & SD", "σ² = Σfᵢ(xᵢ−x̄)²/Σfᵢ; σ = √σ²", "-", "-"],
   ["Coefficient of variation", "CV = (σ/x̄)×100 %", "-", "%"],
   ["Probability rules", "P(A∪B) = P(A)+P(B)−P(A∩B); P(A∩B) = P(A)P(B|A)", "-", "-"],
   ["Bayes' theorem", "P(Aᵢ|B) = P(B|Aᵢ)P(Aᵢ)/ΣP(B|Aⱼ)P(Aⱼ)", "-", "-"],
   ["Binomial", "P(X=r) = C(n,r)pʳqⁿ⁻ʳ; mean np; SD √(npq)", "-", "-"],
   ["Poisson", "P(X=r) = e^(−λ)λʳ/r!; mean = variance = λ", "-", "-"],
   ["Normal areas", "μ±kσ covers 68.27 / 95.45 / 99.73 % for k = 1/2/3", "-", "%"],
   ["Standard error", "SE(X̄) = σ/√n; SE(p̂) = √(pq/n)", "-", "-"],
   ["CI for mean", "x̄ ± 1.96σ/√n (95%); small n: x̄ ± t_(α/2)s/√n", "-", "-"],
   ["Two-sample t-test", "t = (x̄₁−x̄₂)/√(s_p²(1/n₁+1/n₂))", "s_p pooled", "-"],
   ["F-test", "F = s₁²/s₂² (larger/smaller), df (n₁−1, n₂−1)", "-", "-"],
   ["Chi-square test", "χ² = Σ(O−E)²/E", "-", "-"],
   ["Karl Pearson r", "r = cov(x,y)/(σₓσ_y)", "-", "-"],
   ["Spearman ρ", "ρ = 1 − 6Σd²/(n(n²−1))", "d rank gap", "-"],
   ["Least squares", "b = Σ(x−x̄)(y−ȳ)/Σ(x−x̄)²; a = ȳ − bx̄", "-", "-"],
  ],
 },
 {
  "code": "1BMATM301", "scheme": "2025 Scheme", "sem": 3, "title": "Transforms and Statistics (ME Stream)",
  "programmes": ["Mechanical"], "module": "Modules 1-4",
  "items": [
   ["Laplace transform", "F(s) = ∫₀^∞e^(−st)f(t)dt", "-", "-"],
   ["Linearity & shifting", "L{af+bg} = aF+bG; L{e^(at)f(t)} = F(s−a)", "-", "-"],
   ["Derivative rule", "L{f'} = sF − f(0)", "-", "-"],
   ["Standard pairs", "L{tⁿ} = n!/sⁿ⁺¹; L{sin ωt} = ω/(s²+ω²); L{e^(−at)} = 1/(s+a)", "-", "-"],
   ["Convolution", "(f∗g)(t) = ∫₀ᵗf(τ)g(t−τ)dτ ⇔ F(s)G(s)", "-", "-"],
   ["Periodic function", "L{f} = F₁(s)/(1 − e^(−sT)), period T", "-", "-"],
   ["Heaviside shift", "L{u(t−a)f(t−a)} = e^(−as)F(s)", "-", "-"],
   ["Fourier series on (−L, L)", "a₀/2 + Σ(aₙcos nπt/L + bₙ sin nπt/L)", "-", "-"],
   ["Half-range expansion", "even function → cosine series; odd → sine series", "-", "-"],
   ["Descriptive statistics", "x̄ = Σx/n; σ² = Σ(x−x̄)²/n", "-", "-"],
   ["Binomial / Poisson", "B(n,p) mean np; Poisson(λ) mean = variance = λ", "-", "-"],
   ["Normal score", "Z = (X−μ)/σ; table lookup for P(Z≤z)", "-", "-"],
   ["Sampling (CLT)", "X̄ ~ N(μ, σ²/n) for large n", "-", "-"],
   ["Test / CI for mean", "x̄ ± z_(α/2)σ/√n; reject H₀ if |z| > z_(α/2)", "-", "-"],
   ["Least squares fit", "b = Σ(x−x̄)(y−ȳ)/Σ(x−x̄)²; a = ȳ − bx̄", "-", "-"],
   ["Correlation", "r = (Σxy − nx̄ȳ)/√((Σx²−nx̄²)(Σy²−nȳ²))", "-", "-"],
  ],
 },
 {
  "code": "1BCS305", "scheme": "2025 Scheme", "sem": 3, "title": "Data Structures and Applications — Complexity & Analysis Reference",
  "programmes": ["CSE", "ISE", "AI & ML", "AI & Data Science"], "module": "All modules",
  "items": [
   ["Row-major addressing", "Loc(A[i][j]) = base + w(n(i−LB₁) + (j−LB₂))", "w size, n columns", "bytes"],
   ["Sparse matrix (triplet)", "store (row, col, value) for each non-zero element", "-", "-"],
   ["Stack (array)", "push/pop O(1); overflow top = capacity−1; underflow top = −1", "-", "-"],
   ["Infix → postfix", "single scan; pop by precedence; O(n)", "-", "-"],
   ["Linear / binary search", "linear O(n); binary O(log₂n) on sorted data", "n elements", "comparisons"],
   ["Quadratic sorts", "bubble/selection/insertion O(n²); insertion best O(n)", "-", "-"],
   ["Merge sort", "Θ(n log n) all cases; space O(n)", "-", "-"],
   ["Quick sort", "avg Θ(n log n); worst O(n²); space O(log n)", "-", "-"],
   ["Heapsort / heap ops", "build O(n); insert/extract O(log n)", "-", "-"],
   ["Circular queue", "full: (rear+1) mod N = front; empty: front = rear", "N capacity", "-"],
   ["Linked lists", "head insert O(1); search O(n); DLL delete O(1) with pointer", "-", "-"],
   ["Tree counts", "level i max 2^(i−1); height h max 2^h−1 nodes", "h height", "nodes"],
   ["BST / AVL", "BST avg O(log n); AVL via rotations, BF ∈ {−1,0,1}", "-", "-"],
   ["Heap index math", "children of i (1-based): 2i, 2i+1; parent ⌊i/2⌋", "-", "-"],
   ["B-tree (order m)", "node ≥ ⌈m/2⌉ children; height O(log_m n)", "-", "-"],
   ["Graph BFS / DFS", "list O(V+E); matrix O(V²)", "-", "-"],
   ["Hashing (chaining)", "α = n/m; expected search ≈ 1 + α/2", "-", "-"],
  ],
 },
]

BANNER = ("CampusShelf Revision Sheet — original CampusShelf study aid compiled from the topics of the "
          "official VTU syllabus for this course. This is NOT an official VTU Formula Handbook.")

class PDFBuilder:
    def __init__(self):
        self.doc = fitz.open()
        self.W, self.H = fitz.paper_size("a4")
        self.M = 46
        self.page = self.doc.new_page(width=self.W, height=self.H)
        self.y = self.M

    def ensure(self, h):
        if self.y + h > self.H - 48:
            self.page = self.doc.new_page(width=self.W, height=self.H)
            self.y = self.M

    def line(self, s, size=9.0, bold=False, color=(0.09, 0.22, 0.24), x=None, w=None, indent=0, gap=3):
        x = self.M + indent if x is None else x
        w = (self.W - self.M * 2 - indent) if w is None else w
        font = FONT_B if bold else FONT
        fname = "F1" if bold else "F0"
        words = s.split()
        lines, cur = [], ""
        for wd in words:
            trial = (cur + " " + wd).strip()
            if fitz.get_text_length(trial, fontname="helv", fontsize=size) * 1.07 > w:
                lines.append(cur); cur = wd
            else:
                cur = trial
        if cur:
            lines.append(cur)
        lh = size * 1.38
        for ln in lines:
            self.ensure(lh + 2)
            self.page.insert_text(fitz.Point(x, self.y + size), ln,
                                  fontname=fname, fontfile=font, fontsize=size, color=color)
            self.y += lh
        self.y += gap

def build_pdf(sheet):
    subdir = "2022" if sheet["scheme"] == "2022 Scheme" else "2025"
    folder = os.path.join(OUT, subdir)
    os.makedirs(folder, exist_ok=True)
    b = PDFBuilder()
    teal = (0.27, 0.49, 0.47)
    deep = (0.09, 0.22, 0.24)
    soft = (0.28, 0.36, 0.37)
    b.page.draw_rect(fitz.Rect(b.M, b.y, b.W - b.M, b.y + 4), color=teal, fill=True)
    b.y += 16
    b.line("CampusShelf Revision Sheet", size=17, bold=True, color=deep, gap=2)
    b.line(f'{sheet["code"]} — {sheet["title"]}', size=12.5, bold=True, color=teal, gap=2)
    b.line(f'{sheet["scheme"]} · Semester {sheet["sem"]} · ' + " / ".join(sheet["programmes"]) +
           (f' · {sheet["module"]}' if sheet.get("module") else ""),
           size=9, color=soft, gap=6)
    b.line(BANNER, size=8.2, color=(0.45, 0.32, 0.25), gap=10)

    for i, (name, formula, symbols, units) in enumerate(sheet["items"], 1):
        b.ensure(64)
        header = f"{i}. {name}"
        b.line(header, size=9.6, bold=True, color=deep, gap=1)
        # formula line on tinted band
        fh = 9.4 * 1.38 + 6
        b.ensure(fh)
        b.page.draw_rect(fitz.Rect(b.M, b.y - 2, b.W - b.M, b.y + 9.4 * 1.30), color=(0.915, 0.955, 0.945), fill=True)
        b.line("Formula:  " + formula, size=9.4, color=deep, indent=8, gap=1)
        sym = "Symbols:  " + symbols
        if units and units != "-":
            sym += f"    ·  Units: {units}"
        b.line(sym, size=8.3, color=soft, indent=8, gap=8)

    b.ensure(40)
    b.line("— End of revision sheet —", size=8, color=soft, gap=2)
    b.line("CampusShelf · compiled from the official VTU scheme & syllabus documents for this course · verify every formula before examination use.",
           size=7.6, color=soft)
    b.doc.save(os.path.join(folder, sheet["code"] + ".pdf"))
    b.doc.close()

for sh in SHEETS:
    build_pdf(sh)
print("generated", len(SHEETS), "revision sheets")
