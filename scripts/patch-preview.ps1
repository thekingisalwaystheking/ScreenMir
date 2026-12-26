# SPDX-License-Identifier: GPL-3.0-only
# ScreenMir: crop the decoded image once in the native NV12 shader.
$old = @'
// Local composition preview only; 0.1 = most transparent, 1 = opaque.
'@
$new = @'
// ScreenMir: crop each edge by a fraction of its dimension, on the GPU.
IM_API std::int32_t IM_CALL im_session_set_window_crop(
    iPhoneMirror::SessionHandle handle, void* hwnd, float fraction);
// Local composition preview only; 0.1 = most transparent, 1 = opaque.
'@
ReplaceExact (Join-Path $up 'src/Core/include/iPhoneMirror/CoreApi.h') $old $new
$old = @'
std::int32_t IM_CALL im_session_set_window_opacity(iPhoneMirror::SessionHandle handle,
'@
$new = @'
std::int32_t IM_CALL im_session_set_window_crop(iPhoneMirror::SessionHandle handle,
    void* hwnd, float fraction) {
    if (!std::isfinite(fraction) || fraction < 0.0F || fraction > 0.08F)
        return fail(iPhoneMirror::Result::InvalidArgument, L"Invalid edge crop");
    auto context = find_multi_session(handle);
    if (!context) return fail(iPhoneMirror::Result::InvalidArgument, L"Unknown session handle");
    std::shared_lock lifecycle_lock(context->lifecycle_mutex);
    if (!context->capture || context->stopped)
        return fail(iPhoneMirror::Result::InvalidArgument, L"Session is stopped");
    std::scoped_lock renderers_lock(context->renderers_mutex);
    const auto found = context->renderers.find(static_cast<HWND>(hwnd));
    if (found == context->renderers.end())
        return fail(iPhoneMirror::Result::InvalidArgument, L"Unknown preview window");
    found->second->set_crop(fraction);
    return static_cast<std::int32_t>(iPhoneMirror::Result::Ok);
}

std::int32_t IM_CALL im_session_set_window_opacity(iPhoneMirror::SessionHandle handle,
'@
ReplaceExact (Join-Path $up 'src/Core/src/CoreApi.cpp') $old $new
$old = @'
    void set_rotation(std::int32_t quarter_turns) noexcept;
'@
$new = @'
    void set_rotation(std::int32_t quarter_turns) noexcept;
    void set_crop(float fraction) noexcept;
'@
ReplaceExact (Join-Path $up 'src/Core/src/Renderer/D3D11PreviewRenderer.h') $old $new
$old = @'
    float shapePadding;
'@
$new = @'
    float edgeCrop;
'@
ReplaceExact (Join-Path $up 'src/Core/src/Renderer/D3D11PreviewRenderer.cpp') $old $new
$old = @'
        float padding{};
'@
$new = @'
        float edge_crop{};
'@
ReplaceExact (Join-Path $up 'src/Core/src/Renderer/D3D11PreviewRenderer.cpp') $old $new
$old = @'
    std::atomic_int rotation_quarter_turns{};
'@
$new = @'
    std::atomic_int rotation_quarter_turns{};
    std::atomic<float> edge_crop{};
'@
ReplaceExact (Join-Path $up 'src/Core/src/Renderer/D3D11PreviewRenderer.cpp') $old $new
$old = @'
    uv = rotateUv(screenUv(uv));
'@
$new = @'
    uv = rotateUv(screenUv(uv));
    // Crop the decoded image once, not the later limited-resolution copy pass.
    uv = edgeCrop + uv * (1.0 - 2.0 * edgeCrop);
'@
ReplaceExact (Join-Path $up 'src/Core/src/Renderer/D3D11PreviewRenderer.cpp') $old $new
$old = @'
        values.rotation_quarter_turns = static_cast<float>(rotation);
'@
$new = @'
        values.rotation_quarter_turns = static_cast<float>(rotation);
        values.edge_crop = frame ? edge_crop.load(std::memory_order_relaxed) : 0.0F;
'@
ReplaceExact (Join-Path $up 'src/Core/src/Renderer/D3D11PreviewRenderer.cpp') $old $new
$old = @'
void D3D11PreviewRenderer::set_color_output_preference(
'@
$new = @'
void D3D11PreviewRenderer::set_crop(float fraction) noexcept {
    if (!impl_) return;
    impl_->edge_crop.store(fraction, std::memory_order_relaxed);
    request_refresh();
}

void D3D11PreviewRenderer::set_color_output_preference(
'@
ReplaceExact (Join-Path $up 'src/Core/src/Renderer/D3D11PreviewRenderer.cpp') $old $new
