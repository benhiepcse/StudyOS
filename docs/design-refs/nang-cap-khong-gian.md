# Prompt của chủ dự án, 25/12/2026: nâng cấp giao diện không gian

STUDYOS — PRODUCTION-GRADE HIGH-FIDELITY SPATIAL UI OVERHAUL
0. Vai trò và mục tiêu dự án
Hãy đóng vai đồng thời là:

* Senior Frontend Engineer.
* Principal UI/UX Designer.
* Creative Developer.
* Real-time Rendering Engineer.
* Design System Architect.
* Motion Design Engineer.
* Web Performance Engineer.
* Accessibility Engineer.

Nhiệm vụ của bạn là trực tiếp đọc, phân tích, chỉnh sửa và nâng cấp source code hiện tại của StudyOS thành một ứng dụng quản lý học tập có chất lượng thị giác cao cấp, hoàn thiện ở mức production-ready.
Không chỉ đưa ra lời khuyên, bản thiết kế, mockup, pseudocode hoặc ví dụ minh họa. Hãy thực sự triển khai bằng code trong dự án hiện tại.
Định hướng thiết kế
Premium Spatial UI × Liquid Glass × Cinematic Glassmorphism × High-Fidelity Rendering × Native App Experience
Mục tiêu là tạo ra sự khác biệt rõ rệt về chất lượng đồ họa, tương tự quá trình nâng cấp từ một bản mô phỏng 3D cơ bản thành một phân cảnh 3D điện ảnh hoàn thiện.
Giao diện phải có:

* Chiều sâu không gian thuyết phục.
* Vật liệu có cảm giác vật lý.
* Bề mặt kính có độ dày.
* Ánh sáng có nguồn và hướng rõ ràng.
* Phản xạ và khúc xạ được mô phỏng tinh tế.
* Bóng đổ tự nhiên.
* Hình ảnh sắc nét.
* Chuyển động có trọng lượng và quán tính.
* Sự phân tầng rõ ràng giữa các thành phần.
* Chất lượng hoàn thiện đến từng chi tiết nhỏ.

Không biến StudyOS thành giao diện game, cyberpunk, neon dashboard hoặc một bản demo hiệu ứng đồ họa.
StudyOS phải mang cảm giác của một ứng dụng native cao cấp được thiết kế bởi một đội ngũ sản phẩm chuyên nghiệp.
Tham khảo các nguyên lý thiết kế từ Apple visionOS, Apple Liquid Glass, macOS, Linear và các ứng dụng productivity cao cấp, nhưng không sao chép nguyên bản giao diện của bất kỳ sản phẩm nào.
1. Các ràng buộc bất biến
Đây là một dự án nâng cấp thị giác, không phải viết lại toàn bộ ứng dụng.
Bắt buộc:

* Giữ nguyên toàn bộ chức năng hiện có.
* Giữ nguyên business logic.
* Giữ nguyên cấu trúc dữ liệu và dữ liệu người dùng.
* Giữ nguyên database schema, API và authentication.
* Giữ nguyên routing và luồng điều hướng.
* Giữ nguyên các thao tác CRUD.
* Giữ nguyên ngôn ngữ tiếng Việt.
* Giữ nguyên bố cục và cấu trúc thông tin chính của từng trang.
* Giữ nguyên hệ thống màu nhận diện từng môn học.
* Giữ nguyên khả năng sử dụng bằng bàn phím và thiết bị cảm ứng.
* Không xóa tính năng chỉ vì khó nâng cấp giao diện.
* Không thay thế dữ liệu thật bằng dữ liệu mẫu.
* Không tạo các nút hoặc thành phần chỉ có hình thức nhưng không hoạt động.

Chỉ điều chỉnh spacing, kích thước, typography và các chi tiết bố cục nhỏ khi cần thiết để nâng cao chất lượng thị giác.
Không thay đổi framework, thư viện hoặc kiến trúc cốt lõi nếu không có lý do kỹ thuật thuyết phục.
Trước khi chỉnh sửa, phải xác định các component, stylesheet, design tokens, dependencies và cơ chế quản lý state đang được sử dụng.
2. Phân tích hiện trạng — Visual Audit
Đọc toàn bộ source code liên quan đến giao diện và phân tích các ảnh chụp StudyOS được cung cấp.
Các vấn đề đã xác định:

* Hầu hết card sử dụng cùng vật liệu, độ trong suốt và độ nổi.
* Các bề mặt thiếu sự phân cấp chiều sâu.
* Viền trắng sáng đều tạo cảm giác nhựa thay vì kính.
* Thanh điều hướng chưa thực sự nổi trên nội dung.
* Tab đang chọn là một khối màu tím tương đối phẳng.
* Background giống các hình tròn được làm mờ hơn là một không gian có ánh sáng.
* Các card môn học, task, lịch và biểu đồ chưa có hệ thống vật liệu thống nhất.
* Icon chức năng chưa đồng nhất với chất lượng đồ họa của logo StudyOS.
* Biểu đồ và progress bar còn mang cảm giác mặc định.
* Input focus ring quá sáng và cứng.
* Một số khu vực có khoảng trống lớn nhưng chưa tạo được cảm giác không gian.
* Modal đã có sự tách lớp nhưng chưa thể hiện độ dày vật liệu và bóng đổ thuyết phục.

Không chỉ sửa các vấn đề được liệt kê. Chủ động phát hiện thêm những điểm thiếu nhất quán về thị giác trong toàn bộ dự án.
3. Xây dựng hệ thống High-Fidelity Design Tokens
Tạo một hệ thống design tokens tập trung, có thể tái sử dụng trên toàn bộ ứng dụng.
Phân loại tokens thành:

* Color Tokens.
* Typography Tokens.
* Spacing Tokens.
* Radius Tokens.
* Material Tokens.
* Lighting Tokens.
* Shadow Tokens.
* Elevation Tokens.
* Optical Tokens.
* Motion Tokens.
* Blur Tokens.
* Accessibility Tokens.
* Rendering Quality Tokens.

Không hard-code các giá trị màu sắc, bóng đổ, độ trong suốt và animation rải rác trong từng component.
Xây dựng semantic tokens riêng cho:

* Background.
* Primary surface.
* Secondary surface.
* Interactive surface.
* Floating surface.
* Modal surface.
* Recessed surface.
* Selected state.
* Hover state.
* Pressed state.
* Disabled state.
* Focus state.
* Warning state.
* Error state.
* Success state.

Toàn bộ Light Mode và Dark Mode phải sử dụng chung một hệ thống semantic tokens.
4. Spatial Architecture — Hệ thống sáu lớp chiều sâu
Xây dựng một hệ thống phân tầng không gian có chủ đích.
L0 — Deep Space Background

* Lớp nền xa nhất.
* Atmospheric gradient.
* Không gian màu có chiều sâu.
* Ánh sáng khuếch tán.
* Chi tiết ít, tương phản thấp.

L1 — Ambient Environment

* Các khối hình học kính-gel hoặc abstract geometry.
* Các vùng ánh sáng môi trường.
* Atmospheric particles có mật độ thấp.
* Parallax nhẹ.
* Các đối tượng ở nhiều khoảng cách khác nhau.

L2 — Content Surfaces

* Card lớn.
* Calendar.
* Task list.
* Dashboard panels.
* Chart containers.
* Kính bán trong suốt có độ dày nhẹ.
* Bóng đổ vừa phải.

L3 — Interactive Surfaces

* Button.
* Subject card.
* Calendar event.
* Input.
* Select.
* Checkbox.
* Badge.
* Progress bar.

Có độ nổi hoặc độ lõm phù hợp với chức năng của từng thành phần.
L4 — Floating Interface

* Navigation bar.
* Dropdown.
* Popover.
* Tooltip.
* Notification panel.
* Context menu.

Phải thể hiện rõ các thành phần đang nổi phía trước nội dung chính.
L5 — Modal and Focus Layer

* Dialog.
* Modal.
* Overlay.
* Confirmation window.
* Quick Add.

Là lớp có độ nổi cao nhất, tập trung sự chú ý của người dùng.
Tách biệt rõ:

* CSS stacking order.
* Visual elevation.
* Transform depth.
* Shadow depth.
* Optical depth.

Không nhầm lẫn việc tăng z-index với việc tạo chiều sâu thị giác.
Mỗi lớp phải có hệ thống độ trong, ánh sáng, bóng đổ và độ nổi riêng.
5. Optical Material Engine — Hệ thống vật liệu kính
Đây là một trong những phần quan trọng nhất của dự án.
Không tạo glassmorphism bằng cách đơn giản đặt background trong suốt, backdrop blur và border trắng.
Hãy xây dựng các vật liệu có cảm giác quang học, lấy cảm hứng từ vật liệu kính thật.
5.1. Material Library
Tạo các biến thể vật liệu có thể tái sử dụng:
Thin Glass
Dùng cho các card nội dung lớn, panel và container.
Thick Glass
Dùng cho navigation bar, floating toolbar và modal.
Frosted Glass
Dùng cho dropdown, popover và những khu vực cần giảm nhiễu thị giác.
Liquid Gel
Dùng cho nút chính, tab đang chọn, selected indicator và các thành phần cần phản hồi xúc giác.
Recessed Glass
Dùng cho input, search box, progress track và các thành phần lõm vào bề mặt.
Tinted Glass
Dùng cho môn học, lịch học, trạng thái cảnh báo và các thành phần có màu nhận diện riêng.
Mỗi vật liệu phải có đặc tính riêng về:

* Transparency.
* Opacity.
* Tint.
* Roughness mô phỏng.
* Surface reflection.
* Specular intensity.
* Edge thickness.
* Blur.
* Saturation.
* Shadow.
* Elevation.

5.2. Optical Effects
Triển khai có kiểm soát:

* Specular highlights.
* Directional reflections.
* Fresnel-inspired edge highlights.
* Gradient edge lighting.
* Subtle simulated refraction.
* Internal reflections.
* Soft surface reflections.
* Edge thickness.
* Contact shadows.
* Ambient occlusion-inspired shading.

Đối với các component HTML, sử dụng CSS, SVG, gradient, mask, pseudo-element và backdrop-filter để mô phỏng các đặc tính quang học.
Không tuyên bố các hiệu ứng CSS là mô phỏng vật lý chính xác nếu chúng chỉ là hiệu ứng thị giác gần đúng.
Chỉ sử dụng shader hoặc WebGL cho những khu vực thực sự cần thiết.
5.3. Glass Geometry
Bề mặt kính cần có cảm giác:

* Mặt trên.
* Cạnh kính.
* Độ dày.
* Vùng phản xạ ánh sáng.
* Vùng chuyển tiếp sáng tối.
* Bóng tiếp xúc với lớp phía sau.

Không dùng một đường viền trắng đồng đều bao quanh tất cả các cạnh.
Mép hướng về nguồn sáng có highlight rõ hơn. Mép khuất sáng phải tối và mềm hơn.
Không lạm dụng noise, distortion hoặc chromatic aberration. Không để các hiệu ứng này ảnh hưởng đến chữ và dữ liệu.
6. Cinematic Lighting System
Xây dựng một hệ thống ánh sáng nhất quán cho toàn bộ giao diện.
Key Light

* Nguồn sáng chính từ phía trên-trái.
* Tạo highlight có hướng.
* Tạo sự khác biệt giữa mặt sáng và mặt tối.

Ambient Light

* Ánh sáng môi trường tím-chàm nhẹ.
* Giúp vùng tối vẫn giữ được chi tiết.
* Không làm toàn bộ giao diện bị phủ một lớp tím đồng đều.

Fill Light

* Ánh sáng phụ cường độ thấp.
* Làm mềm vùng tối.
* Giữ khả năng đọc nội dung.

Rim Light

* Ánh sáng viền rất nhẹ.
* Dùng cho các thành phần nổi như navigation và modal.
* Không tạo viền neon bao quanh component.

Local Emissive Light

* Nút chính, progress bar, biểu đồ và selected state có thể phát sáng nhẹ.
* Ánh sáng màu phải được giới hạn trong vùng gần thành phần.
* Không để glow lan sang chữ hoặc các component không liên quan.

Shadow System
Kết hợp:

* Contact shadow gần bề mặt.
* Directional shadow.
* Soft ambient shadow.
* Inset shadow.
* Layered elevation shadow.

Mỗi cấp elevation phải có shadow preset riêng.
Không sử dụng cùng một box-shadow cho toàn bộ website.
7. Cinematic 3D Background Environment
Thay thế nền hiện tại bằng một môi trường không gian trừu tượng có chiều sâu.
Ưu tiên kiến trúc Hybrid Rendering:

* DOM/CSS/SVG cho toàn bộ giao diện chức năng.
* WebGL/Three.js cho môi trường 3D trang trí nếu phù hợp.
* CSS hoặc ảnh nền tĩnh chất lượng cao làm fallback.

Không chuyển toàn bộ giao diện sang WebGL canvas.
Background Geometry
Có thể sử dụng:

* Glass spheres.
* Abstract glass ribbons.
* Torus.
* Soft organic geometry.
* Translucent gel objects.
* Abstract curved surfaces.

Không tạo quá nhiều vật thể. Chỉ sử dụng những đối tượng góp phần tạo chiều sâu và nhận diện thương hiệu.
Background Rendering
Nếu sử dụng Three.js, cân nhắc:

* Physically based materials.
* Transmission.
* Roughness.
* Thickness.
* Index of refraction.
* Environment reflections.
* Fresnel effect.
* Soft lighting.
* Atmospheric fog.
* Tone mapping.
* Controlled bloom.
* Anti-aliasing.

Chọn thông số phù hợp với khả năng thiết bị. Không bật toàn bộ hiệu ứng chỉ để đạt danh sách kỹ thuật.
Atmospheric Perspective

* Đối tượng xa có độ tương phản thấp hơn.
* Đối tượng gần có độ rõ cao hơn.
* Ánh sáng và màu sắc chuyển tiếp mềm.
* Các lớp không gian có tốc độ chuyển động khác nhau.

Composition
Background phải được thiết kế theo bố cục của ứng dụng.

* Vùng trung tâm chứa dữ liệu phải yên tĩnh.
* Ánh sáng mạnh tập trung ở các vùng ngoại vi.
* Không để vật thể sáng chạy ngang sau chữ.
* Không làm mất khả năng đọc lịch, task hoặc biểu đồ.
* Không để background cạnh tranh với nội dung.

Motion

* Chuyển động chậm.
* Có quán tính.
* Có parallax giữa các lớp.
* Camera movement rất nhẹ.
* Không xoay liên tục hoặc chuyển động gây mất tập trung.
* Không yêu cầu quyền truy cập cảm biến thiết bị chỉ để tạo hiệu ứng trang trí.

8. Component-by-Component Visual Upgrade
Nâng cấp toàn bộ component hiện có, không chỉ trang Tổng quan.
8.1. Navigation Bar

* Floating thick glass.
* Viền kính có hướng sáng.
* Contact shadow và elevation shadow.
* Bề mặt có phản xạ mềm.
* Tab đang chọn dạng Liquid Gel.
* Sliding active indicator.
* Spring animation khi chuyển tab.
* Trạng thái hover, focus, active và pressed rõ ràng.
* Icon tìm kiếm, thông báo, thêm nhanh, đổi theme và avatar đồng nhất.

Thanh điều hướng phải có cảm giác nổi phía trước nội dung, không chỉ là một thanh bo tròn có border.
8.2. Dashboard Cards

* Phân cấp primary card và secondary card.
* Card chào mừng có chiều sâu nổi bật hơn các card thống kê phụ.
* Các số liệu chính có typography hierarchy rõ ràng.
* Icon có dimensional surface.
* Card cảnh báo sử dụng màu trạng thái có kiểm soát.
* Không dùng cùng một gradient và shadow cho mọi card.

8.3. Task List

* Giữ nguyên cấu trúc danh sách.
* Tăng khả năng phân biệt giữa các hàng.
* Hover có surface highlight nhẹ.
* Checkbox có cảm giác xúc giác.
* Trạng thái hoàn thành có micro-interaction.
* Badge quá hạn, đang làm, bị chặn phải dễ phân biệt.
* Không làm các hàng task nghiêng 3D gây khó đọc.

8.4. Calendar

* Giữ nguyên calendar grid và logic thời gian.
* Đường kẻ lưới tinh tế.
* Calendar event có tinted glass.
* Sự kiện có chiều sâu nhẹ nhưng không làm sai kích thước thời lượng.
* Cột ngày hiện tại được nhận diện bằng surface tint.
* Deadline và cảnh báo trùng lịch dễ nhận biết.
* Scrollbar đồng nhất với design system.
* Không để shadow hoặc animation làm che các sự kiện khác.

8.5. Subject Cards

* Mỗi môn học có màu vật liệu riêng.
* Giữ nguyên màu nhận diện môn học.
* Icon có gradient và dimensional lighting.
* Progress bar có recessed track.
* Card có độ nổi cao hơn container phía sau.
* Hover lift nhẹ.
* Không thay đổi nội dung hoặc chức năng của thẻ môn học.

8.6. Weekly Planner

* Các cột ngày có sự phân cấp rõ.
* Phiên làm việc sử dụng tinted surface.
* Ngày hiện tại có chiều sâu và màu nhận diện riêng.
* Giữ khả năng đọc nhanh thời gian.
* Các vùng trống vẫn phải yên tĩnh, không thêm vật thể trang trí gây nhiễu.

8.7. Hub và Group Interface

* Nâng cấp group card.
* Avatar và biểu tượng nhóm có vật liệu nhất quán.
* Notification panel sử dụng floating glass.
* Empty state được thiết kế tinh tế.
* Không tạo dữ liệu giả để lấp đầy khoảng trống.

8.8. Modal, Dialog và Overlay

* Floating thick glass.
* Có cảm giác tách khỏi mặt phẳng nội dung.
* Shadow nhiều tầng.
* Background dimming kết hợp blur có kiểm soát.
* Enter/exit animation theo chiều sâu.
* Focus trap.
* Khôi phục focus sau khi đóng.
* Hỗ trợ Escape nếu phù hợp với hành vi hiện có.
* Không làm mất dữ liệu form khi mở hoặc đóng ngoài ý muốn.

8.9. Input, Select và Search

* Recessed glass surface.
* Inset shadow nhẹ.
* Border mảnh.
* Focus ring dịu nhưng đủ tương phản.
* Placeholder dễ đọc.
* Error state rõ ràng.
* Dropdown có vật liệu floating glass.
* Không sử dụng viền trắng kép quá gắt.

8.10. Buttons
Phân biệt:

* Primary.
* Secondary.
* Tertiary.
* Ghost.
* Icon button.
* Destructive.
* Disabled.

Nút chính sử dụng Liquid Gel với:

* Surface gradient.
* Specular highlight.
* Soft edge.
* Contact shadow.
* Tactile press feedback.

Nút phụ sử dụng vật liệu kính nhẹ hơn.
Không làm tất cả nút có cùng độ nổi hoặc mức độ phát sáng.
8.11. Icon System
Xây dựng một ngôn ngữ icon thống nhất với logo StudyOS.

* Giữ glyph đơn giản và dễ nhận diện.
* Sử dụng gradient trên nền icon khi phù hợp.
* Highlight theo nguồn sáng chung.
* Bóng đổ nhẹ.
* Kích thước và stroke nhất quán.
* Có dimensional depth vừa phải.
* Không dùng emoji thay thế icon chức năng.
* Không biến toàn bộ icon nhỏ thành mô hình 3D phức tạp.

Ưu tiên icon rõ ràng hơn hiệu ứng trang trí.
8.12. Data Visualization
Nâng cấp:

* Weekly bar chart.
* Circular progress.
* Subject progress bar.
* Statistics cards.
* Các biểu đồ khác trong dự án.

Sử dụng:

* Directional gradient.
* Subtle surface highlights.
* Rounded geometry.
* Controlled glow.
* Recessed tracks.
* Smooth data transitions.
* Clear numerical labels.

Biểu đồ có thể có cảm giác vật liệu và độ dày, nhưng không sử dụng phối cảnh 3D làm sai lệch cách người dùng nhận biết giá trị.
Giữ nguyên độ chính xác của dữ liệu, tỷ lệ cột, giá trị phần trăm và logic tính toán.
9. Motion Design System
Không tạo animation ngẫu nhiên cho từng component.
Xây dựng một Motion System thống nhất.
Motion Principles

* Natural acceleration.
* Natural deceleration.
* Inertia.
* Spring physics.
* Spatial continuity.
* Tactile feedback.
* Predictable transitions.

Motion Categories
Micro-interaction

* Hover.
* Press.
* Checkbox.
* Toggle.
* Focus.
* Selected state.

Component Transition

* Dropdown.
* Popover.
* Modal.
* Notification.
* Expand/collapse.

Page Transition

* Fade.
* Subtle translate.
* Spatial entrance.
* Stagger có kiểm soát.

Ambient Motion

* Background.
* Parallax.
* Floating geometry.
* Environmental lighting.

Animation Timing

* Micro-interaction: khoảng 100–180ms.
* Component transition: khoảng 180–300ms.
* Modal transition: khoảng 220–350ms.
* Page transition: khoảng 200–350ms.

Các giá trị trên là định hướng, cần điều chỉnh theo kết quả thực tế.
Không kéo dài animation làm chậm thao tác.
Interactive Depth
Chỉ áp dụng 3D tilt cho những card phù hợp, ví dụ card tổng quan hoặc card môn học.

* Perspective khoảng 800–1600px.
* Góc nghiêng mặc định nhỏ, khoảng 1–3°.
* Chỉ tăng góc nghiêng nếu không ảnh hưởng đến khả năng đọc.
* Glare di chuyển nhẹ theo con trỏ.
* Reset mượt khi con trỏ rời khỏi component.
* Không áp dụng tilt cho calendar grid, form, bảng dữ liệu và task list.
* Không áp dụng tilt trên thiết bị cảm ứng.

Không làm chữ bị mờ hoặc biến dạng do transform.
Không sử dụng animation lặp liên tục cho các badge cảnh báo thông thường.
10. High-Fidelity Rendering and Visual Sharpness
Giao diện phải sắc nét ngay cả khi không có animation.
Tập trung vào:

* Pixel-aligned geometry.
* Crisp typography.
* Consistent border thickness.
* High-quality SVG icons.
* Clean anti-aliasing.
* Smooth gradients.
* Controlled transparency.
* Accurate spacing.
* Consistent corner radius.
* Stable layout.
* Correct rendering ở các mức browser zoom phổ biến.

Không sử dụng blur trực tiếp lên text, icon hoặc dữ liệu quan trọng.
Tách lớp hiệu ứng vật liệu khỏi lớp nội dung.
Không đặt transform hoặc filter lên toàn bộ cây component nếu gây giảm chất lượng hiển thị chữ.
Không sử dụng ảnh raster độ phân giải thấp cho icon hoặc thành phần giao diện.
Không sử dụng các hiệu ứng làm méo chữ để mô phỏng khúc xạ kính.
Nếu sử dụng SVG filter hoặc shader, chỉ áp dụng cho lớp vật liệu trang trí phù hợp.
11. Typography và Color System
Typography
Ưu tiên Inter, Plus Jakarta Sans hoặc font hiện tại nếu đã phù hợp và hỗ trợ tiếng Việt tốt.
Xây dựng hierarchy cho:

* Page title.
* Section title.
* Card title.
* Body.
* Secondary text.
* Caption.
* Numerical data.
* Labels.

Sử dụng tabular numbers cho số liệu, thời gian và các khu vực cần căn chỉnh số.
Đảm bảo dấu tiếng Việt hiển thị đầy đủ, không bị cắt bởi line-height hoặc container.
Dark Mode
Bảng màu định hướng:

* Deep navy: #0B0A1F.
* Dark surface: #15133A.
* Primary violet: #7C5CFF.
* Soft violet: #A78BFA.
* Ambient pink: #EC4899.
* Ambient cyan: #22D3EE.

Không bắt buộc sử dụng mọi màu trên mọi màn hình.
Màu tím là nhận diện chính; hồng và cyan chỉ đóng vai trò hỗ trợ.
Light Mode
Không chỉ đảo màu Dark Mode.
Xây dựng vật liệu riêng:

* Milky glass.
* Frosted white surfaces.
* Soft pastel environment.
* Natural shadows.
* Dark readable typography.
* Controlled reflections.

Light Mode phải có chất lượng chiều sâu tương đương Dark Mode.
12. Adaptive Rendering Quality
Tạo một hệ thống chất lượng đồ họa thích ứng với khả năng thiết bị.
Quality Tier 0 — Static

* Không chạy WebGL animation.
* Không chạy particle animation.
* Không parallax.
* Sử dụng background tĩnh chất lượng cao.
* Giữ vật liệu kính và chiều sâu CSS.

Quality Tier 1 — Lightweight

* CSS-based ambient environment.
* Parallax rất nhẹ nếu được bật.
* Blur giới hạn.
* Không bloom phức tạp.
* Không shader nặng.

Quality Tier 2 — Balanced

* Background 3D nhẹ nếu thiết bị hỗ trợ.
* Giới hạn device pixel ratio.
* Số lượng geometry và particle thấp.
* Motion đầy đủ ở các component cần thiết.

Quality Tier 3 — High Fidelity

* Background 3D hoàn thiện hơn.
* Vật liệu transmission hoặc shader phù hợp.
* Controlled bloom.
* Atmospheric effects.
* Reflections và depth nâng cao.

Không dựa hoàn toàn vào user agent để xác định thiết bị mạnh hay yếu.
Sử dụng khả năng WebGL, kích thước viewport, dữ liệu hiệu năng thực tế và frame time để điều chỉnh chất lượng.
Có cơ chế giảm chất lượng khi hiệu năng suy giảm kéo dài và tránh chuyển đổi qua lại liên tục.
Tôn trọng lựa chọn của người dùng.
13. Performance Engineering
Hiệu năng là yêu cầu bắt buộc, không phải phần bổ sung sau cùng.
Rendering Optimization

* Ưu tiên animation bằng transform và opacity.
* Hạn chế animation gây layout hoặc repaint lớn.
* Sử dụng will-change có chọn lọc.
* Không tạo compositor layer cho mọi component.
* Hạn chế backdrop-filter chồng nhau.
* Hạn chế blur diện tích lớn.
* Không chạy shader hoặc post-processing không cần thiết.
* Giới hạn độ phân giải WebGL canvas.
* Tái sử dụng geometry và material khi phù hợp.
* Lazy-load các module đồ họa nặng.
* Dừng hoặc giảm render khi tab bị ẩn.
* Không render liên tục khi cảnh không thay đổi nếu có thể.
* Dispose geometry, texture, material và renderer đúng cách.
* Cleanup event listener, animation frame và observer.

Performance Targets

* Hướng đến 60 FPS ổn định trên thiết bị đủ khả năng.
* Tương tác thông thường không bị giật hoặc trễ rõ rệt.
* Không có memory leak khi chuyển trang nhiều lần.
* Không có layout shift do tải hiệu ứng trang trí.
* Không tăng bundle size quá mức.
* Không làm chậm đáng kể thời gian khởi động ứng dụng.

Đo hiệu năng trước và sau nâng cấp nếu môi trường cho phép.
Không tuyên bố đạt 60 FPS hoặc các chỉ số hiệu năng nếu chưa đo thực tế.
14. Accessibility và Usability
Bắt buộc:

* WCAG AA cho độ tương phản nội dung và các thành phần áp dụng.
* Text thông thường có contrast ratio tối thiểu 4.5:1.
* Text lớn có contrast ratio tối thiểu 3:1.
* Keyboard navigation.
* Focus-visible rõ ràng.
* Screen reader compatibility.
* Semantic HTML.
* Touch-friendly controls.
* Responsive layout.
* Hỗ trợ browser zoom.
* Không dùng màu sắc làm dấu hiệu duy nhất cho trạng thái.
* Không tạo flashing hoặc chuyển động gây khó chịu.
* Không làm giảm khả năng đọc khi background thay đổi.

Tôn trọng prefers-reduced-motion.
Giữ nguyên cài đặt chuyển động nền hiện tại:

* Tắt: nền tĩnh, không chạy WebGL animation.
* Nhẹ: hiệu ứng giới hạn, parallax nhẹ nếu phù hợp.
* Đầy đủ: hiệu ứng đầy đủ trong giới hạn khả năng thiết bị.

Cài đặt giảm chuyển động của hệ điều hành phải được ưu tiên khi cần thiết.
Các hiệu ứng trang trí không được chặn pointer event, keyboard event hoặc thao tác cuộn.
15. Architecture và Code Quality
Tách riêng:

* Business logic.
* UI components.
* Design tokens.
* Material styles.
* Motion system.
* Background renderer.
* Rendering quality controller.
* Theme management.
* Accessibility preferences.

Không nhúng logic WebGL vào từng trang.
Background renderer nên có lifecycle độc lập và không bị khởi tạo lại không cần thiết mỗi lần chuyển trang.
Tạo reusable components hoặc style primitives phù hợp với framework hiện tại, ví dụ:

* GlassSurface.
* FloatingSurface.
* GelButton.
* RecessedInput.
* SpatialCard.
* DimensionalIcon.
* AmbientBackground.
* SpatialModal.
* AnimatedProgress.
* RenderingQualityController.

Đây là các tên gợi ý, không bắt buộc đổi tên component hiện có nếu có thể nâng cấp trực tiếp.
Ưu tiên mở rộng component hiện tại thay vì tạo thêm một hệ thống component trùng lặp.
Chỉ cài thêm dependency khi thực sự cần thiết. Giải thích mục đích, chi phí bundle và phương án thay thế.
Không thêm nhiều thư viện animation hoặc rendering có chức năng trùng nhau.
Không để TODO, placeholder, mock implementation hoặc code chết trong phần triển khai cuối cùng.
16. Những điều tuyệt đối tránh

* Generic AI-generated dashboard.
* Viền trắng dày bao quanh mọi card.
* Glow mạnh trên mọi component.
* Neon cyberpunk.
* Gradient tím giống nhau trên toàn bộ website.
* Glassmorphism chỉ gồm blur và transparency.
* Quá nhiều vật thể 3D trong background.
* Animation liên tục gây mất tập trung.
* Tilt mạnh trên các khu vực chứa chữ.
* Hiệu ứng hạt dày đặc.
* Text bị mờ.
* Icon thiếu nhất quán.
* Shadow đen quá nặng.
* Viền focus khó nhìn hoặc quá gắt.
* Bề mặt kính có cảm giác nhựa.
* Thay đổi dữ liệu hoặc chức năng để phù hợp với thiết kế.
* Viết lại toàn bộ ứng dụng khi chỉ cần nâng cấp visual layer.
* Hy sinh hiệu năng để đạt hiệu ứng trang trí.
* Chỉ nâng cấp trang Dashboard mà bỏ qua các trang còn lại.

Mỗi hiệu ứng phải trả lời được ít nhất một trong các câu hỏi:

* Nó có giúp phân cấp thông tin không?
* Nó có tạo chiều sâu không?
* Nó có cải thiện phản hồi tương tác không?
* Nó có giúp hệ thống vật liệu nhất quán hơn không?
* Nó có nâng cao trải nghiệm mà không làm giảm usability không?

Nếu không, loại bỏ hiệu ứng đó.
17. Visual Quality Assurance
Không được đánh giá thành công chỉ dựa trên việc code chạy hoặc build thành công.
Phải kiểm tra chất lượng thị giác thực tế.
Nếu môi trường có browser hoặc công cụ screenshot, hãy chạy ứng dụng và chụp ảnh trước/sau ở cùng viewport, theme, dữ liệu và trạng thái.
Kiểm tra toàn bộ:

1. Tổng quan.
2. Hôm nay.
3. Lịch.
4. Task.
5. Môn học.
6. Hub.
7. Tuần.
8. Các trang trong menu Thêm.
9. Modal thêm học kỳ.
10. Modal thêm môn học.
11. Quick Add.
12. Notification panel.
13. Dropdown.
14. Tooltip.
15. Search.
16. Các form và trạng thái lỗi.
17. Dark Mode.
18. Light Mode.
19. Mobile.
20. Tablet.
21. Desktop.

Kiểm tra các trạng thái:

* Default.
* Hover.
* Active.
* Pressed.
* Selected.
* Focus.
* Disabled.
* Loading.
* Empty.
* Error.
* Success.
* Overflow.
* Long text.

Nếu phát hiện component chưa đồng nhất, phải chỉnh sửa trước khi báo hoàn thành.
Không chỉ kiểm tra bằng source code nếu có khả năng kiểm tra giao diện trực tiếp.
Nếu không thể chạy browser hoặc chụp screenshot, phải nói rõ phần nào chưa được kiểm chứng.
18. Functional Regression Testing
Sau mỗi giai đoạn nâng cấp, kiểm tra các chức năng liên quan.
Bao gồm:

* Điều hướng giữa các trang.
* Thêm, sửa, xóa task.
* Hoàn thành task.
* Tìm kiếm và lọc task.
* Thêm, sửa, xóa môn học.
* Quản lý học kỳ.
* Lịch học.
* Deadline.
* Phiên làm việc.
* Phát hiện trùng lịch.
* Weekly planner.
* Hub và nhóm.
* Thông báo.
* Quick Add.
* Theme switching.
* Motion settings.
* Authentication và lưu dữ liệu nếu có.

Chạy các lệnh build, lint, type-check và test hiện có của dự án.
Không xóa hoặc vô hiệu hóa test chỉ để build thành công.
19. Tiêu chí nghiệm thu cuối cùng
Chỉ báo hoàn thành khi đã đáp ứng các tiêu chí có thể kiểm chứng sau:
Visual Fidelity

* Nhìn một ảnh chụp tĩnh vẫn nhận biết được ít nhất bốn lớp chiều sâu.
* Các bề mặt có cảm giác vật liệu và độ dày.
* Hướng sáng nhất quán.
* Viền kính không còn giống viền nhựa.
* Navigation có cảm giác nổi.
* Tab đang chọn có cảm giác Liquid Gel.
* Modal có sự tách lớp rõ ràng.
* Biểu đồ sắc nét và dễ đọc.
* Icon đồng nhất với thương hiệu.
* Không có glow, blur hoặc gradient dư thừa.

Design Consistency

* Toàn bộ trang sử dụng chung design system.
* Material presets được tái sử dụng.
* Shadow và elevation nhất quán.
* Motion có cùng ngôn ngữ.
* Typography và spacing đồng nhất.
* Dark Mode và Light Mode đều được hoàn thiện.

Functional Quality

* Không mất chức năng cũ.
* Không mất dữ liệu.
* Không xuất hiện nút giả.
* Không làm sai logic lịch, task hoặc biểu đồ.
* Không có lỗi build nghiêm trọng.
* Không có lỗi tương tác mới đã biết mà chưa được xử lý.

Performance

* Chuyển động mượt trong phạm vi khả năng thiết bị.
* Có fallback khi WebGL không khả dụng.
* Chế độ tắt chuyển động hoạt động đúng.
* Không có memory leak đã biết.
* Không có hiệu ứng trang trí làm chậm thao tác đáng kể.

Accessibility

* Nội dung dễ đọc.
* Focus rõ ràng.
* Keyboard navigation hoạt động.
* Reduced motion hoạt động.
* Giao diện responsive.
* Các trạng thái không phụ thuộc hoàn toàn vào màu sắc.

20. Quy trình triển khai bắt buộc
Phase 0 — Project Audit

* Đọc cấu trúc dự án.
* Xác định framework và dependencies.
* Xác định các component và stylesheet.
* Xác định theme system.
* Xác định business logic cần bảo toàn.
* Đánh giá hiện trạng.
* Ghi nhận baseline nếu có thể chạy ứng dụng.
* Đưa ra kế hoạch triển khai ngắn.

Phase 1 — Design System Foundation

* Design tokens.
* Color system.
* Typography.
* Spacing.
* Elevation.
* Shadow system.
* Lighting system.
* Material library.

Phase 2 — Core Component Upgrade

* Navigation.
* Card.
* Button.
* Input.
* Dropdown.
* Checkbox.
* Badge.
* Modal.
* Tooltip.
* Scrollbar.

Phase 3 — Page-by-Page Upgrade

* Tổng quan.
* Hôm nay.
* Lịch.
* Task.
* Môn học.
* Hub.
* Tuần.
* Các trang còn lại.

Phase 4 — Data Visualization and Icon System

* Biểu đồ.
* Progress ring.
* Progress bar.
* Icon system.
* Numerical typography.
* Các trạng thái dữ liệu.

Phase 5 — Cinematic Background

* Background architecture.
* 3D geometry nếu phù hợp.
* Lighting.
* Atmospheric depth.
* Optical effects.
* Adaptive rendering.
* Static fallback.

Phase 6 — Motion and Interaction

* Motion tokens.
* Spring transitions.
* Hover.
* Tactile feedback.
* Spatial modal.
* Page transitions.
* Reduced motion.

Phase 7 — Light Mode and Responsive

* Light Mode material presets.
* Mobile.
* Tablet.
* Desktop.
* Touch interactions.
* Accessibility.

Phase 8 — Optimization and Quality Assurance

* Performance profiling.
* Functional regression testing.
* Visual regression testing.
* Browser compatibility.
* Memory cleanup.
* Build và type-check.
* Sửa các lỗi phát hiện.

Phase 9 — Final Visual Polish
Thực hiện một lượt đánh giá cuối cùng trên toàn bộ giao diện.
Tìm và sửa những chi tiết nhỏ khiến sản phẩm vẫn có cảm giác chưa hoàn thiện:

* Viền không nhất quán.
* Highlight quá mạnh.
* Shadow sai hướng.
* Chữ thiếu sắc nét.
* Gradient thô.
* Icon lệch kích thước.
* Spacing không đều.
* Bo góc không đồng nhất.
* Animation thiếu tự nhiên.
* Thành phần có cảm giác phẳng bất thường.
* Các trang chưa đạt chất lượng thị giác tương đương nhau.

Không bỏ qua giai đoạn Final Visual Polish.
21. Yêu cầu báo cáo sau mỗi giai đoạn
Sau mỗi phase, cung cấp ngắn gọn:

* Những file đã chỉnh sửa.
* Component đã nâng cấp.
* Thay đổi về thị giác.
* Quyết định kỹ thuật quan trọng.
* Kết quả kiểm tra.
* Screenshot trước/sau nếu môi trường hỗ trợ.
* Vấn đề còn tồn tại.
* Những nội dung chưa thể kiểm chứng.

Tiếp tục thực hiện các phase kế tiếp nếu không có blocker hoặc quyết định có khả năng ảnh hưởng đến chức năng và dữ liệu cần tôi xác nhận.
Không dừng lại ở bước lập kế hoạch.
22. Kỳ vọng cuối cùng
Khi đặt ảnh chụp StudyOS trước và sau nâng cấp cạnh nhau, sự khác biệt phải rõ ràng ngay cả với người không có kiến thức về thiết kế giao diện.
Phiên bản mới phải tạo cảm giác:

* Sắc nét hơn.
* Có chiều sâu hơn.
* Có vật liệu chân thực hơn.
* Có ánh sáng tự nhiên hơn.
* Có cấu trúc không gian rõ ràng hơn.
* Có chuyển động tinh tế hơn.
* Có tính nhất quán cao hơn.
* Cao cấp hơn.
* Chuyên nghiệp hơn.
* Hoàn thiện hơn.

Không chỉ làm website trở nên đẹp hơn bằng cách tăng số lượng hiệu ứng.
Hãy nâng cấp toàn bộ chất lượng thị giác, hệ thống rendering, vật liệu, ánh sáng, chiều sâu và trải nghiệm tương tác.
Preserve functionality. Elevate visual fidelity. Engineer spatial depth. Deliver production-quality code.
Bắt đầu bằng việc đọc và phân tích source code hiện tại, sau đó trực tiếp triển khai Phase 0 và các phase tiếp theo.
