export async function poster(file) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw Error("Select a JPG, PNG or WebP up to 5 MB");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const image = canvas.toDataURL("image/jpeg", 0.8);
  if (image.length > 900000) throw Error("Please choose a smaller image");
  return image;
}
export async function loadCheckout() {
  if (window.Razorpay) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = resolve;
    script.onerror = () =>
      reject(Error("Razorpay could not load. Check your connection."));
    document.head.append(script);
  });
}
export function checkout(order, email) {
  return new Promise((resolve, reject) => {
    const form = new window.Razorpay({
      ...order,
      name: "EventSphere",
      prefill: { email },
      theme: { color: "#6939ed" },
      timeout: 480,
      handler: resolve,
      modal: {
        ondismiss: () =>
          reject(
            Error("Checkout closed. Unpaid seats return within 10 minutes."),
          ),
      },
    });
    form.open();
  });
}
