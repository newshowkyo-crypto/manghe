from pathlib import Path
p=Path(__file__).resolve().parents[1]/'src/api/routes/admin.js';s=p.read_text(encoding='utf-8')
s=s.replace("const router = express.Router();",'''const router = express.Router();
function resourcePermission(resource,action){
  return (req,res,next)=>{
    req.params.table=resource;
    return require('../middleware/admin-auth').requirePermission(action)(req,res,next);
  };
}''',1)
mapping={
('get','/dashboard/stats'):('dashboard','list'),
('get','/statistics/overall'):('statistics_overall','list'),
('get','/statistics/user_game_summary'):('statistics_user_game_summary','list'),
('get','/member_tag/dashboard'):('member_tag','list'),
('get','/RiskAlert/dashboard'):('risk_alert','list'),
('get','/complaint/list'):('complaint','list'),
('post','/complaint/process'):('complaint','update'),
('get','/complaint/config'):('complaint_reason','list'),
('post','/complaint/config'):('complaint_reason','update'),
('get','/data_clean/list'):('data_clean','list'),
('post','/data_clean/execute'):('data_clean','execute'),
('get','/auth/permissions/:id'):('auth_group','detail'),
('post','/auth/permissions'):('auth_group','update'),
}
for (method,route),(resource,action) in mapping.items():
 old=f"router.{method}('{route}', adminAuth,"
 new=f"router.{method}('{route}', adminAuth, resourcePermission('{resource}','{action}'),"
 assert old in s,(method,route)
 s=s.replace(old,new,1)
p.write_text(s,encoding='utf-8');print('13 specialized admin routes now enforce resource/action permission')
