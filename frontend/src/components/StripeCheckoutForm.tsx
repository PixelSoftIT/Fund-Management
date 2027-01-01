import { useState } from 'react'
import { PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js'

// The parent component already knows the donationId (it got it back from the
// /api/payments/create-intent call before rendering this form), so this component
// doesn't need to re-derive it — the client-side PaymentIntent Stripe.js hands back
// after confirmPayment() doesn't reliably expose custom metadata anyway.
export function StripeCheckoutForm({ onSuccess }: { onSuccess: () => void }) {
  const stripe = useStripe()
  const elements = useElements()
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!stripe || !elements) return
    setSubmitting(true)
    setError(null)

    const { error: stripeError, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
    })

    if (stripeError) {
      setError(stripeError.message || 'Payment could not be completed. Please try again.')
      setSubmitting(false)
      return
    }

    if (paymentIntent && paymentIntent.status === 'succeeded') {
      onSuccess()
    }
    setSubmitting(false)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <PaymentElement />
      {error && <p className="text-red-700 text-sm" role="alert">{error}</p>}
      <button
        type="submit"
        disabled={!stripe || submitting}
        className="focus-ring w-full bg-brand text-ivory font-semibold py-3 rounded-lg hover:bg-brand-light transition-colors disabled:opacity-50"
      >
        {submitting ? 'Processing…' : 'Complete payment'}
      </button>
      <p className="text-xs text-ink/60 text-center">Payments are processed securely by Stripe. We never see or store your card details.</p>
    </form>
  )
}
