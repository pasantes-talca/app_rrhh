import {useQuery} from '@tanstack/react-query';
import {getVacationPlan} from '../api/vacations-registration';

export function useVacationPlan(from:string,to:string){
  return useQuery({queryKey:['vacation-plan',from,to],queryFn:()=>getVacationPlan(from,to),enabled:Boolean(from&&to&&from<=to),retry:false,staleTime:60_000});
}
