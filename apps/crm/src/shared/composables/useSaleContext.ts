import { useLiveQuery } from './useLiveQuery'
import { shiftService } from '@/shared/services/shift.service'
import { useRegisterStore } from '@/shared/stores/register.store'

// Where this device can sell right now, kept current: undefined while loading,
// null when the shop has shifts off, otherwise its register and today's shift.
export const useSaleContext = () => {
  const register = useRegisterStore()
  const query = useLiveQuery(() => shiftService.saleContext(register.registerId), [() => register.registerId])
  return query.data
}
