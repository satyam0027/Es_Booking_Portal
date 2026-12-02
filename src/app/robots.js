/** Keep the whole portal out of search engines. */
export default function robots() {
  return {
    rules: {
      userAgent: '*',
      disallow: '/',
    },
  }
}
