# STUDYOS — FULL LIQUID GLASS UI/UX ENGINEERING

## 1. ROLE

Act as a Senior UI/UX Designer, Frontend Architect, Creative Developer, and Liquid Glass Design Engineer.

Your mission is to design and implement StudyOS using a unified, premium Liquid Glass design language across the entire application.

Read the StudyOS PRD, SDD, existing source code, and CLAUDE.md before implementation.

## 2. MANDATORY SKILL

Use the installed skill:

- Playful-Design/liquid-glass-skill

The skill must be actively used throughout UI design, component development, visual effects, and frontend implementation.

Do not merely acknowledge the skill. Read its instructions and apply the relevant techniques.

## 3. GLOBAL LIQUID GLASS REQUIREMENT

Every visible UI component and every application layout must follow the Liquid Glass design language.

Liquid Glass must be the foundation of the entire Design System, not an optional decorative effect.

Do not create conventional, flat, generic SaaS interfaces.

Do not simply use transparent backgrounds and backdrop blur as a substitute for Liquid Glass.

Implement a cohesive material system incorporating:

- Optical refraction
- Specular highlights
- Edge distortion
- Translucent glass surfaces
- Layered depth
- Dynamic lighting
- Subtle chromatic dispersion
- Glass tinting
- Fluid shape transitions
- Liquid morphing
- Spring-based animations
- Interactive light reflections
- GPU-accelerated effects where appropriate

Use GLSL shaders, WebGL, SVG filters, CSS, and Motion according to their suitability and the installed skill's capabilities.

Create an original StudyOS visual identity inspired by Liquid Glass principles without copying Apple's interfaces.

## 4. ALL LAYOUTS MUST BE LIQUID

Apply the Liquid Glass design system to every screen:

### Personal Workspace

- Dashboard
- Today Task
- Weekly Task
- Task Manager
- Course Management
- Document Library
- Personal Calendar
- Exam Schedule
- Deadline Management
- Grade Management
- Goal Management
- Focus Timer
- Stopwatch
- Productivity Analytics
- Study History

### Team Hub

- Hub Dashboard
- Hub Creation
- Hub Joining
- Kanban Board
- Shared Calendar
- Member Management
- Task Assignment
- Task Detail
- Project Timeline
- Team Analytics

### AI Workspace

- AI Assistant
- AI Scheduling Dashboard
- Schedule Conflict Detection
- Rescheduling Suggestions
- Before and After Schedule Comparison
- Workload Analysis
- AI Recommendation Panels

### System Screens

- Login
- Registration
- Onboarding
- Profile
- Settings
- Notifications
- Error Pages
- Loading Screens
- Empty States

No screen may fall back to a generic, visually disconnected UI design.

## 5. ALL COMPONENTS MUST BE LIQUID

Every component must belong to the same Liquid Glass Design System.

### Navigation Components

- Sidebar
- Navbar
- Header
- Footer
- Bottom Navigation
- Floating Dock
- Breadcrumb
- Tabs
- Pagination
- Navigation Rail

### Input Components

- Button
- Icon Button
- Input
- Textarea
- Search Bar
- Checkbox
- Radio Button
- Switch
- Slider
- Select
- Combobox
- Date Picker
- Time Picker
- File Upload
- Segmented Control

### Display Components

- Card
- Task Card
- Course Card
- Hub Card
- Widget
- Badge
- Avatar
- Data Table
- List
- Accordion
- Progress Bar
- Progress Ring
- Heatmap
- Statistics Card
- Chart Container
- Calendar Event
- Timeline
- Kanban Column

### Overlay Components

- Modal
- Dialog
- Alert Dialog
- Drawer
- Sheet
- Popover
- Tooltip
- Dropdown Menu
- Context Menu
- Command Palette

### Feedback Components

- Toast
- Alert
- Notification
- Skeleton
- Loading Indicator
- Spinner
- Empty State
- Error State
- Success State

### Specialized Components

- Liquid Calendar
- Liquid Kanban Board
- Liquid Focus Timer
- Liquid Analytics Dashboard
- Liquid AI Chat Interface
- Liquid Schedule Timeline
- Liquid File Manager
- Liquid Grade Table
- Liquid Goal Tracker

All components must share consistent glass materials, lighting direction, edge treatment, border radius, animation behavior, and visual hierarchy.

## 6. LIQUID GLASS MATERIAL SYSTEM

Create reusable material variants:

- Liquid Clear — transparent and refractive
- Liquid Frosted — translucent with controlled blur
- Liquid Tinted — tinted with module-specific colors
- Liquid Elevated — floating panels and overlays
- Liquid Interactive — responsive to user interaction
- Liquid Dense — optimized for information-heavy components

Create a centralized material engine and shared components instead of implementing unrelated glass effects for each screen.

Define centralized tokens for:

- Glass opacity
- Blur intensity
- Refraction intensity
- Glass thickness
- Edge highlights
- Chromatic dispersion
- Shadow depth
- Light direction
- Corner radius
- Animation duration
- Spring physics

All component variants must remain visually consistent.

## 7. COLOR PALETTE

Use the StudyOS Soft Productivity palette as the foundation.

### Light Mode

- Primary: #6C3CFF
- Background: #F8F9FD
- Surface: #FFFFFF
- Primary Text: #0F1530
- Secondary Text: #64748B
- Border: #E3E6F4
- Primary Tint: #EFE9FF

### Dark Mode

- Background: #111326
- Surface: #1D2035
- Primary: #A78BFA
- Primary Text: #F8FAFC
- Secondary Text: #A1A6BF
- Border: #34384F

### Module Accent Colors

- Dashboard: #6C3CFF
- Courses: #3D8BFD
- Tasks: #D97706
- Calendar: #0891B2
- Focus Timer: #DB2777
- Team Hub: #9333EA
- Analytics: #059669
- Documents: #475569
- AI Scheduling: #4F46E5
- Grades: #0D9488
- Goals: #EA580C
- Exams: #DC2626

Convert these colors into coordinated glass tints, reflections, highlights, and interaction states.

Avoid excessive rainbow effects or inconsistent gradients.

## 8. DESIGN REFERENCES

Use these resources for design research and component implementation:

- https://meniscus.site/gallery
- https://meniscus.site/components
- https://meniscus.site/effects
- https://opaline.buildlab.in/components/
- https://21st.dev/community/components/explore/liquid-glass-ui-components
- https://liquikit.dev/
- https://liquidglass.onemorethink.dev/
- https://lucianlabs.dev/uxui-prompt/

Use these as technical and visual references. Do not clone existing proprietary interfaces.

## 9. RESPONSIVE LIQUID GLASS

Maintain the complete Liquid Glass identity on every device.

Desktop:

- Floating glass sidebar
- Glass workspace panels
- Adaptive glass dashboard grid
- Contextual glass inspector

iPad:

- Adaptive glass navigation
- Responsive grid
- Touch-friendly controls
- Landscape and portrait support

Mobile:

- Floating liquid bottom navigation
- Liquid sheets
- Glass task cards
- Fluid screen transitions
- Touch-responsive glass controls

Do not remove the Liquid Glass visual identity when switching between screen sizes.

## 10. PERFORMANCE AND ACCESSIBILITY

Liquid Glass must not compromise application usability.

- Maintain readable text and sufficient contrast.
- Keep semantic status colors recognizable.
- Do not apply distortion to text or important data.
- Optimize shader execution and GPU usage.
- Avoid unnecessary WebGL contexts.
- Pause unnecessary off-screen animations.
- Support prefers-reduced-motion.
- Provide adaptive rendering quality.
- Support Safari, Chrome, Edge and Firefox.
- Test iPadOS and mobile browsers.
- Use lightweight frosted Liquid Glass fallbacks when optical refraction is unsupported.

Even fallback components must preserve the Liquid Glass visual identity.

## 11. LIVE LIQUID GLASS PLAYGROUND

Create a development-only route:

/ui-playground

This route must display every reusable Liquid Glass component in a running interactive environment.

Include:

- All material variants
- All component categories
- Light and Dark Mode
- Interactive component states
- Desktop, iPad and Mobile layouts
- Glass effects and animations
- Refraction controls
- Transparency controls
- Blur controls
- Lighting controls
- Tint controls

All controls must work.

Do not deliver only screenshots or static mockups.

## 12. IMPLEMENTATION CONSTRAINTS

Follow the existing StudyOS architecture:

- Next.js
- React
- TypeScript
- Tailwind CSS
- shadcn/ui
- Modular Monolith

Preserve existing application logic, authentication, database contracts, API endpoints, RBAC, RLS, and Business Rules.

If the application already contains conventional UI components, refactor them into the centralized Liquid Glass Design System without breaking their functionality.

Do not rewrite unrelated backend modules.

## 13. EXECUTION WORKFLOW

Step 1: Read PRD, SDD and installed skill instructions.

Step 2: Audit every existing screen, layout and component.

Step 3: Create a complete Liquid Glass component inventory.

Step 4: Implement centralized Design Tokens and Material Engine.

Step 5: Build the reusable Liquid Glass Component Library.

Step 6: Implement the live UI Playground.

Step 7: Apply the Design System to every application module.

Step 8: Verify responsive behavior across all devices.

Step 9: Test animations, performance, accessibility and functionality.

Step 10: Review all screens to identify any visually inconsistent, non-Liquid components.

## 14. ACCEPTANCE CRITERIA

The implementation is complete only when:

- Every application screen uses the Liquid Glass Design System.
- Every visible component follows the same Liquid Glass material language.
- All components are reusable and consistent.
- Light and Dark Mode work correctly.
- Desktop, iPad and Mobile layouts work correctly.
- All interactive controls function as intended.
- The UI Playground runs successfully.
- No generic or visually disconnected components remain.
- Existing StudyOS functionality is preserved.
- Performance and accessibility are verified.
- Browser limitations and fallback behavior are documented.

Do not claim completion until the application has been built, launched, visually inspected, and functionally tested.

The final result must feel like a premium, cohesive Liquid Glass academic operating system rather than a conventional dashboard with isolated glass effects.

Begin by auditing the project and presenting the Liquid Glass architecture and implementation plan.

## 15. Collapsible Glass Sidebar

