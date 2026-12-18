#include <setjmp.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <jpeglib.h>

/* Adapted from the #1819 reference. Decode every scanline and fail on the
 * first JPEG warning. Keep only one output row and discard decoded pixels. */
struct decoder_error {
    struct jpeg_error_mgr manager;
    jmp_buf abort;
};

static void fail(j_common_ptr decoder)
{
    struct decoder_error *error = (struct decoder_error *)decoder->err;
    longjmp(error->abort, 1);
}

static void reject_warning(j_common_ptr decoder, int level)
{
    if (level < 0)
        fail(decoder);
}

int validate_jpeg(const unsigned char *bytes, unsigned int length)
{
    if (!bytes || length < 4 || length > 8u * 1024u * 1024u)
        return 0;

    struct jpeg_decompress_struct *decoder = calloc(1, sizeof(*decoder));
    if (!decoder)
        return 0;

    struct decoder_error error;
    decoder->err = jpeg_std_error(&error.manager);
    error.manager.error_exit = fail;
    error.manager.emit_message = reject_warning;
    if (setjmp(error.abort)) {
        jpeg_destroy_decompress(decoder);
        free(decoder);
        return 0;
    }

    jpeg_create_decompress(decoder);
    jpeg_mem_src(decoder, bytes, length);
    if (jpeg_read_header(decoder, TRUE) != JPEG_HEADER_OK ||
        (uint64_t)decoder->image_width * decoder->image_height > 40000000u)
        fail((j_common_ptr)decoder);

    if (!jpeg_start_decompress(decoder))
        fail((j_common_ptr)decoder);

    JSAMPARRAY row = (*decoder->mem->alloc_sarray)(
        (j_common_ptr)decoder, JPOOL_IMAGE,
        decoder->output_width * decoder->output_components, 1);
    while (decoder->output_scanline < decoder->output_height) {
        if (jpeg_read_scanlines(decoder, row, 1) != 1)
            fail((j_common_ptr)decoder);
    }

    if (!jpeg_finish_decompress(decoder))
        fail((j_common_ptr)decoder);

    jpeg_destroy_decompress(decoder);
    free(decoder);
    return 1;
}
