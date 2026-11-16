const loginRes = await fetch('http://localhost:3000/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'ketoankho01',password:'Password123'})});
const lj = await loginRes.json();
const t = lj.accessToken;
console.log('login', loginRes.status, !!t);
const chatRes = await fetch('http://localhost:3000/api/v1/ai/chat',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${t}`},body:JSON.stringify({message:'Cho toi biet cong thuc vat ly hoc nang luong hat nhan va lich su phat trien ReactJS'})});
const cj = await chatRes.json();
console.log('chat status', chatRes.status);
console.log(JSON.stringify(cj).slice(0,2000));
