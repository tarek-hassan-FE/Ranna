// Online booking is intentionally closed until an online payment gateway exists.
// The booking domain, capability tokens, review access and the atomic
// ranna_book_queue transaction remain in place, so reopening the flow only
// requires deciding how an online reservation is paid for and flipping this flag.
export const guestBookingEnabled = false;
export const bookingClosedMessage = "Online booking is paused until online payment is available. Join the queue on arrival. الحجز الإلكتروني متوقف لحد ما الدفع الإلكتروني يتاح. سجّل دورك لما توصل.";
