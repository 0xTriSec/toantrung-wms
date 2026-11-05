import { useCallback, useEffect, useState } from 'react';
import { getAllLots, getEntities, getMaterials } from './materialStorage';
export function useCatalogData(){
 const [data,setData]=useState(()=>({materials:[] as ReturnType<typeof getMaterials>,suppliers:[] as ReturnType<typeof getEntities>,warehouses:[] as ReturnType<typeof getEntities>,units:[] as ReturnType<typeof getEntities>,lots:[] as ReturnType<typeof getAllLots>}));
 const [loading,setLoading]=useState(true);const [error,setError]=useState('');
 const reload=useCallback(()=>{setLoading(true);try{setData({materials:getMaterials(),suppliers:getEntities('suppliers'),warehouses:getEntities('warehouses'),units:getEntities('units'),lots:getAllLots()});setError('');}catch(e){setError(e instanceof Error?e.message:'Không tải được danh mục.');}finally{setLoading(false);}},[]);
 useEffect(()=>{reload();window.addEventListener('focus',reload);window.addEventListener('storage',reload);return()=>{window.removeEventListener('focus',reload);window.removeEventListener('storage',reload);};},[reload]);
 return {...data,loading,error,reload};
}
